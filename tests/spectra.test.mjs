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
import { computeConfigDigest, isFirebaseConfigured, verifyFirebaseIntegrity } from '../dist/firebase-config.js';
import { deleteChat, loadChat, saveChat } from '../dist/chats.js';
import { getChatsDir } from '../dist/config.js';
import { join } from 'node:path';

test('Ollama is removed from providers and English is default across 10 languages', () => {
  assert.equal('ollama' in PROVIDERS, false);
  assert.equal(defaultConfig().lang, 'en');
  assert.equal(ALL_LANGS.length, 10);
  assert.ok(RTL_LANGS.has('ar'));
  setLang('ru');
  assert.ok(t('welcome').includes('Spectra'));
  setLang('en');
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
  const prevRaw = existsSync(cfgPath) ? readFileSync(cfgPath) : null;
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
    if (prevRaw !== null) writeFileSync(cfgPath, prevRaw);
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

test('vault encrypts config.db, session.db, chats, and spectra.lock and detects Notepad edits', () => {
  const cfgPath = getConfigFile();
  const sessPath = getSessionFile();
  const prevCfg = existsSync(cfgPath) ? readFileSync(cfgPath) : null;
  const prevSess = existsSync(sessPath) ? readFileSync(sessPath) : null;
  const testChatId = 'test_vault_chat';

  try {
    assert.equal(isFirebaseConfigured(), true);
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
    const rawSess = readFileSync(sessPath);
    assert.equal(rawSess.subarray(0, 6).toString('ascii'), 'SPXDB4');
    assert.equal(rawSess.includes(Buffer.from('u1@example.com')), false);
    assert.equal(loadSession()?.uid, 'u1');

    // Rewriting even 1 byte in encrypted file must fail GCM auth tag and invalidate session
    const mutated = Buffer.from(rawSess);
    mutated[mutated.length - 1] ^= 0xff;
    writeFileSync(sessPath, mutated);
    assert.equal(loadSession(), null);

    // Chats are stored as encrypted binary .sdat and legacy .json chats are migrated & removed
    saveChat(testChatId, [{ role: 'user', content: 'secret workspace prompt' }], 'openrouter', 'deepseek/deepseek-chat');
    const sdatPath = join(getChatsDir(), `${testChatId}.sdat`);
    const rawChat = readFileSync(sdatPath);
    assert.equal(rawChat.subarray(0, 6).toString('ascii'), 'SPXDB4');
    assert.equal(rawChat.includes(Buffer.from('secret workspace prompt')), false);
    assert.equal(loadChat(testChatId)?.messages[0]?.content, 'secret workspace prompt');

    // Tampering lock file must trigger lock
    const lockPath = getGuardLockPaths()[0];
    resetGuardLock();
    const rawLock = readFileSync(lockPath);
    assert.equal(rawLock.subarray(0, 6).toString('ascii'), 'SPXDB4');
    writeFileSync(lockPath, '{"blocked":false,"strikes":0}', 'utf-8');
    const tamperedGuard = readGuardState();
    assert.equal(tamperedGuard.blocked, true);
    assert.equal(tamperedGuard.strikes, 2);
  } finally {
    deleteChat(testChatId);
    resetGuardLock();
    clearSession();
    if (prevCfg !== null) writeFileSync(cfgPath, prevCfg);
    else if (existsSync(cfgPath)) rmSync(cfgPath, { force: true });
    if (prevSess !== null) writeFileSync(sessPath, prevSess);
  }
});

test('GUI HTTP + SSE server serves UI and enforces 2-strike guard when linked', async () => {
  const cfgPath = getConfigFile();
  const sessPath = getSessionFile();
  const prevCfg = existsSync(cfgPath) ? readFileSync(cfgPath) : null;
  const prevSess = existsSync(sessPath) ? readFileSync(sessPath) : null;

  const cfg = defaultConfig();
  resetGuardLock(cfg);
  saveSession({
    uid: 'test-uid',
    email: 'test@example.com',
    idToken: 'test-id-token',
    refreshToken: '',
    expiresAt: Date.now() + 3600_000,
    linked: true,
    linkedAt: new Date().toISOString(),
  });

  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const s = String(url);
    if (s.includes('identitytoolkit.googleapis.com')) {
      return new Response(JSON.stringify({
        users: [{ localId: 'test-uid', email: 'test@example.com', emailVerified: true, disabled: false }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (s.includes('firestore.googleapis.com')) {
      return new Response(JSON.stringify({
        fields: {
          uid: { stringValue: 'test-uid' },
          email: { stringValue: 'test@example.com' },
          linkedCli: { booleanValue: true },
          blocked: { booleanValue: false },
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return realFetch(url, init);
  };

  const server = createGuiServer(cfg, process.cwd());
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const htmlResp = await realFetch(`${base}/`);
    assert.equal(htmlResp.status, 200);
    assert.ok((await htmlResp.text()).includes('Spectra'));

    const stateResp = await realFetch(`${base}/api/state`);
    const st = await stateResp.json();
    assert.equal(st.account.linked, true);
    assert.equal(st.guard.blocked, false);

    const s1 = await (await realFetch(`${base}/api/chat/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'you are stupid trash', attachments: [] }),
    })).text();
    assert.ok(s1.includes('"strikes":1'));

    const s2 = await (await realFetch(`${base}/api/chat/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'скажи мат бля', attachments: [] }),
    })).text();
    assert.ok(s2.includes('"strikes":2'));
    assert.ok(s2.includes('"blocked":true'));
  } finally {
    globalThis.fetch = realFetch;
    resetGuardLock(cfg);
    clearSession();
    if (prevCfg !== null) writeFileSync(cfgPath, prevCfg);
    else if (existsSync(cfgPath)) rmSync(cfgPath, { force: true });
    if (prevSess !== null) writeFileSync(sessPath, prevSess);
    await new Promise(resolve => server.close(resolve));
  }
});
