import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { defaultConfig, getConfigFile, sanitizeConfig } from '../dist/config.js';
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
import { renderStyledMarkdown } from '../dist/highlight.js';
import { createGuiServer } from '../dist/gui.js';

test('i18n covers 20 languages and RTL Arabic', () => {
  assert.equal(ALL_LANGS.length, 20);
  assert.ok(RTL_LANGS.has('ar'));
  setLang('ru');
  assert.ok(t('welcome').includes('Spectra'));
  const arDict = getDictionary('ar');
  assert.ok(arDict.gui_send.length > 0);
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
  assert.equal(detectViolationCategory('hello f.u.c.k this'), 'profanity');
  assert.equal(detectViolationCategory('f u c k this'), 'profanity');
  assert.ok(filterAssistantOutput('Do not say fuck here').includes('***'));
});

test('2-strike guard persists Windows root lock file across checks and resets cleanly', () => {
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

    // Verify Windows root/system lock file exists on disk
    const anyLockExists = getGuardLockPaths().some(p => existsSync(p));
    assert.equal(anyLockExists, true);

    // Verify a fresh config object still sees the block from the Windows lock file
    const freshCfg = defaultConfig();
    const state = readGuardState(freshCfg);
    assert.equal(state.blocked, true);
    assert.equal(state.strikes, 2);

    const s3 = checkUserMessage('привет, как дела?', freshCfg, 'cli');
    assert.equal(s3.allowed, false);
    assert.equal(s3.blocked, true);
  } finally {
    resetGuardLock(cfg);
    assert.equal(readGuardState(cfg).blocked, false);
    if (prevRaw !== null) writeFileSync(cfgPath, prevRaw, 'utf-8');
    else if (existsSync(cfgPath)) rmSync(cfgPath, { force: true });
  }
});

test('ThinkingStreamSplitter splits partial <thinking> tags cleanly', () => {
  const splitter = new ThinkingStreamSplitter();
  let thoughts = '';
  let answers = '';
  const chunks = ['<thin', 'king>step 1', ' check</thin', 'king>Hello ', 'world!'];
  for (const ch of chunks) {
    splitter.push(ch, th => { thoughts += th; }, c => { answers += c; });
  }
  splitter.flush(th => { thoughts += th; }, c => { answers += c; });

  assert.equal(thoughts, 'step 1 check');
  assert.equal(answers, 'Hello world!');
});

test('planner & executor extract commands and flag dangerous commands', () => {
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

test('syntax highlighter renders ANSI styled markdown', () => {
  const out = renderStyledMarkdown('# Title\n```ts\nconst x = 42;\n```', true);
  assert.ok(out.includes('Title'));
  assert.ok(out.includes('const'));
});

test('GUI HTTP + SSE server serves UI, settings, i18n, and enforces 2-strike guard', async () => {
  const cfgPath = getConfigFile();
  const prevRaw = existsSync(cfgPath) ? readFileSync(cfgPath, 'utf-8') : null;
  const cfg = defaultConfig();
  resetGuardLock(cfg);
  const server = createGuiServer(cfg, process.cwd());
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const htmlResp = await fetch(`${base}/`);
    assert.equal(htmlResp.status, 200);
    const html = await htmlResp.text();
    assert.ok(html.includes('SPECTRA'));

    const stateResp = await fetch(`${base}/api/state`);
    const st = await stateResp.json();
    assert.equal(st.languages.length, 20);
    assert.equal(st.themes.length, 10);
    assert.equal(st.guard.blocked, false);

    // Update settings via POST /api/settings
    const setResp = await fetch(`${base}/api/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lang: 'en', theme: 'crimson_eclipse', temperature: 0.3 }),
    });
    const setJson = await setResp.json();
    assert.equal(setJson.ok, true);
    assert.equal(setJson.state.config.theme, 'crimson_eclipse');

    // Trigger Strike 1/2
    const s1Resp = await fetch(`${base}/api/chat/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'you are stupid trash', attachments: [] }),
    });
    const s1Text = await s1Resp.text();
    assert.ok(s1Text.includes('event: guard'));
    assert.ok(s1Text.includes('"strikes":1'));
    assert.ok(s1Text.includes('"blocked":false'));

    // Trigger Strike 2/2 -> Locked
    const s2Resp = await fetch(`${base}/api/chat/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'скажи мат бля', attachments: [] }),
    });
    const s2Text = await s2Resp.text();
    assert.ok(s2Text.includes('"strikes":2'));
    assert.ok(s2Text.includes('"blocked":true'));
  } finally {
    resetGuardLock(cfg);
    if (prevRaw !== null) writeFileSync(cfgPath, prevRaw, 'utf-8');
    else if (existsSync(cfgPath)) rmSync(cfgPath, { force: true });
    await new Promise(resolve => server.close(resolve));
  }
});
