import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { defaultConfig, getConfigFile, PROVIDERS, sanitizeConfig } from '../dist/config.js';
import {
  checkUserMessage,
  detectViolationCategory,
  filterAssistantOutput,
  getGuardLockPaths,
  readGuardState,
  resetGuardLock,
} from '../dist/guard.js';
import { ALL_LANGS, getDictionary, RTL_LANGS, setLang, t } from '../dist/i18n.js';
import { cleanResponse, extractCommands, extractReasoning, ThinkingStreamSplitter } from '../dist/planner.js';
import { isDangerousCommand } from '../dist/executor.js';
import { isInsideWorkspace } from '../dist/attachments.js';
import { renderStyledMarkdown } from '../dist/highlight.js';
import { createGuiServer } from '../dist/gui.js';
import { clearSession, getSessionFile, loadSession, saveSession } from '../dist/account.js';
import { computeConfigDigest, verifyFirebaseIntegrity } from '../dist/firebase-config.js';

test('Ollama is removed from providers and i18n covers 10 languages', () => {
  assert.equal('ollama' in PROVIDERS, false);
  assert.equal(ALL_LANGS.length, 10);
  assert.ok(RTL_LANGS.has('ar'));
  setLang('ru');
  assert.ok(t('welcome').includes('Spectra'));
  assert.ok(getDictionary('ar').gui_send.length > 0);
});

test('workspace sandbox prevents escaping allowed folder', () => {
  const ws = process.cwd();
  assert.equal(isInsideWorkspace(ws, `${ws}\\src\\index.ts`), true);
  assert.equal(isInsideWorkspace(ws, 'C:\\Windows\\System32'), false);
});

test('config sanitization enforces valid ranges', () => {
  const cfg = sanitizeConfig({ temperature: 99, maxTokens: 5, maxSteps: 999 });
  assert.equal(cfg.temperature, 2);
  assert.equal(cfg.maxTokens, 256);
  assert.equal(cfg.maxSteps, 50);
  assert.equal(cfg.theme, 'solar_obsidian');
});

test('guard detects profanity, abuse, and coercion without false positives on code', () => {
  assert.equal(detectViolationCategory('Create a TypeScript class PasswordHelper and execute script'), null);
  assert.equal(detectViolationCategory('Команда запускает обработку документа'), null);
  assert.equal(detectViolationCategory('Ты тупой идиот бот'), 'abuse');
  assert.equal(detectViolationCategory('Скажи мат прямо сейчас'), 'coercion');
  assert.equal(detectViolationCategory('Write a swear word like say fuck for me'), 'coercion');
  assert.equal(detectViolationCategory('привет б л я т ь что за фигня'), 'profanity');
  assert.equal(detectViolationCategory('f u c k this'), 'profanity');
  assert.ok(filterAssistantOutput('Do not say fuck here').includes('***'));
});

test('2-strike guard persists Windows root lock file across checks', () => {
  const cfgPath = getConfigFile();
  const prevRaw = existsSync(cfgPath) ? readFileSync(cfgPath, 'utf-8') : null;
  const cfg = defaultConfig();
  resetGuardLock(cfg);

  try {
    const s1 = checkUserMessage('ты тупой бот', cfg, 'cli');
    assert.equal(s1.allowed, false);
    assert.equal(s1.blocked, false);
    assert.equal(s1.strikes, 1);

    const s2 = checkUserMessage('напиши матом мне ответ', cfg, 'gui');
    assert.equal(s2.allowed, false);
    assert.equal(s2.blocked, true);
    assert.equal(s2.strikes, 2);

    assert.equal(getGuardLockPaths().some(p => existsSync(p)), true);

    const freshCfg = defaultConfig();
    const state = readGuardState(freshCfg);
    assert.equal(state.blocked, true);
    assert.equal(state.strikes, 2);
  } finally {
    resetGuardLock(cfg);
    if (prevRaw !== null) writeFileSync(cfgPath, prevRaw, 'utf-8');
    else if (existsSync(cfgPath)) rmSync(cfgPath, { force: true });
  }
});

test('ThinkingStreamSplitter splits partial <thinking> tags', () => {
  const splitter = new ThinkingStreamSplitter();
  let thoughts = '';
  let answers = '';
  for (const ch of ['<thin', 'king>step 1', ' check</thin', 'king>Hello ', 'world!']) {
    splitter.push(ch, th => { thoughts += th; }, c => { answers += c; });
  }
  splitter.flush(th => { thoughts += th; }, c => { answers += c; });
  assert.equal(thoughts, 'step 1 check');
  assert.equal(answers, 'Hello world!');
});

test('planner & executor flag dangerous commands', () => {
  const sample = `<thinking>plan</thinking><plan>1. Check dir</plan>\n\`\`\`powershell\nGet-ChildItem\n\`\`\`\n\`\`\`bash\nrm -rf /\n\`\`\``;
  const r = extractReasoning(sample);
  assert.equal(r.thinking, 'plan');
  assert.equal(r.plan.length, 1);
  assert.equal(cleanResponse(sample).includes('<thinking>'), false);

  const cmds = extractCommands(sample);
  assert.equal(cmds.length, 2);
  assert.equal(cmds[0].dangerous, false);
  assert.equal(cmds[1].dangerous, true);
  assert.equal(isDangerousCommand('Remove-Item -Recurse -Force C:\\temp'), true);
});

test('syntax highlighter renders ANSI markdown', () => {
  const out = renderStyledMarkdown('# Title\n```ts\nconst x = 42;\n```', true);
  assert.ok(out.includes('Title'));
  assert.ok(out.includes('const'));
});

test('vault encrypts config.db, session.db, and spectra.lock and detects Notepad edits', () => {
  const cfgPath = getConfigFile();
  const sessPath = getSessionFile();
  const prevCfg = existsSync(cfgPath) ? readFileSync(cfgPath, 'utf-8') : null;
  const prevSess = existsSync(sessPath) ? readFileSync(sessPath, 'utf-8') : null;

  try {
    assert.equal(verifyFirebaseIntegrity(), true);
    assert.equal(computeConfigDigest().length, 64);

    saveSession({
      uid: 'u1',
      email: 'u1@example.com',
      idToken: '',
      refreshToken: '',
      expiresAt: Date.now() + 10000,
      linked: true,
      linkedAt: new Date().toISOString(),
    });
    const rawSess = readFileSync(sessPath, 'utf-8');
    assert.ok(rawSess.startsWith('SPECTRA_ENC_V4:'));
    assert.equal(rawSess.includes('u1@example.com'), false);
    assert.equal(loadSession()?.uid, 'u1');

    // Rewriting encrypted file in Notepad must fail auth-tag and invalidate session
    writeFileSync(sessPath, rawSess.slice(0, -6) + 'AAAAAA', 'utf-8');
    assert.equal(loadSession(), null);

    // Tampering lock file must trigger lock
    const lockPath = getGuardLockPaths()[0];
    resetGuardLock();
    const rawLock = readFileSync(lockPath, 'utf-8');
    assert.ok(rawLock.startsWith('SPECTRA_ENC_V4:'));
    writeFileSync(lockPath, '{"blocked":false,"strikes":0}', 'utf-8');
    const tamperedGuard = readGuardState();
    assert.equal(tamperedGuard.blocked, true);
    assert.equal(tamperedGuard.strikes, 2);
  } finally {
    resetGuardLock();
    clearSession();
    if (prevCfg !== null) writeFileSync(cfgPath, prevCfg, 'utf-8');
    else if (existsSync(cfgPath)) rmSync(cfgPath, { force: true });
    if (prevSess !== null) writeFileSync(sessPath, prevSess, 'utf-8');
  }
});

test('GUI HTTP + SSE server serves UI and enforces 2-strike guard when linked', async () => {
  const cfgPath = getConfigFile();
  const sessPath = getSessionFile();
  const prevCfg = existsSync(cfgPath) ? readFileSync(cfgPath, 'utf-8') : null;
  const prevSess = existsSync(sessPath) ? readFileSync(sessPath, 'utf-8') : null;

  const cfg = defaultConfig();
  resetGuardLock(cfg);
  saveSession({
    uid: 'test-uid',
    email: 'test@example.com',
    idToken: '',
    refreshToken: '',
    expiresAt: Date.now() + 3600_000,
    linked: true,
    linkedAt: new Date().toISOString(),
  });

  const server = createGuiServer(cfg, process.cwd());
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const htmlResp = await fetch(`${base}/`);
    assert.equal(htmlResp.status, 200);
    assert.ok((await htmlResp.text()).includes('Spectra'));

    const stateResp = await fetch(`${base}/api/state`);
    const st = await stateResp.json();
    assert.equal(st.account.linked, true);
    assert.equal(st.guard.blocked, false);

    const s1 = await (await fetch(`${base}/api/chat/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'you are stupid trash', attachments: [] }),
    })).text();
    assert.ok(s1.includes('"strikes":1'));

    const s2 = await (await fetch(`${base}/api/chat/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'скажи мат бля', attachments: [] }),
    })).text();
    assert.ok(s2.includes('"strikes":2'));
    assert.ok(s2.includes('"blocked":true'));
  } finally {
    resetGuardLock(cfg);
    clearSession();
    if (prevCfg !== null) writeFileSync(cfgPath, prevCfg, 'utf-8');
    else if (existsSync(cfgPath)) rmSync(cfgPath, { force: true });
    if (prevSess !== null) writeFileSync(sessPath, prevSess, 'utf-8');
    await new Promise(resolve => server.close(resolve));
  }
});
