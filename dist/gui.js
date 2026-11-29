import * as http from 'node:http';
import { exec } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { getAppRoot } from './paths.js';
import { clearSession, startBrowserLinkFlow, syncAccountWithFirestore } from './account.js';
import { callApi, testProviderConnection } from './api.js';
import { listWorkspaceFiles, pickWorkspaceFolderDialog } from './attachments.js';
import { chatToMarkdown, deleteChat, listChats, loadChat, newChatId, saveChat } from './chats.js';
import { defaultConfig, PROVIDERS, sanitizeConfig, saveConfig } from './config.js';
import { isDangerousCommand, runCommand } from './executor.js';
import { checkUserMessage, readGuardState } from './guard.js';
import { ALL_LANGS, getDictionary, LANG_NAMES, RTL_LANGS, setLang, t } from './i18n.js';
import { cleanResponse, extractCommands, extractReasoning } from './planner.js';
import { setTheme, THEMES, th } from './ui.js';
let activeServer = null;
let activeUrl = null;
function loadGuiHtml(resolvedRoot) {
    try {
        const sea = process.getBuiltinModule?.('node:sea');
        if (sea?.isSea?.() && sea.getAsset) {
            return sea.getAsset('gui.html', 'utf8');
        }
    }
    catch {
        /* not running inside SEA */
    }
    const htmlPath = join(resolvedRoot, 'assets', 'gui.html');
    return readFileSync(htmlPath, 'utf-8');
}
function openBrowserWindow(url) {
    if (process.platform === 'win32') {
        const ps = `
$edge1 = "$env:ProgramFiles(x86)\\Microsoft\\Edge\\Application\\msedge.exe"
$edge2 = "$env:ProgramFiles\\Microsoft\\Edge\\Application\\msedge.exe"
$chrome = "$env:ProgramFiles\\Google\\Chrome\\Application\\chrome.exe"
if (Test-Path $edge1) { Start-Process $edge1 "--app=${url}" }
elseif (Test-Path $edge2) { Start-Process $edge2 "--app=${url}" }
elseif (Test-Path $chrome) { Start-Process $chrome "--app=${url}" }
else { Start-Process "${url}" }
`;
        const enc = Buffer.from(ps, 'utf16le').toString('base64');
        exec(`powershell -NoProfile -ExecutionPolicy Bypass -EncodedCommand ${enc}`);
    }
    else if (process.platform === 'darwin') {
        exec(`open "${url}"`);
    }
    else {
        exec(`xdg-open "${url}"`);
    }
}
export function createDesktopShortcut(projectRoot) {
    return new Promise((res) => {
        if (process.platform !== 'win32') {
            res(false);
            return;
        }
        const psScriptPath = join(projectRoot, 'Create-Desktop-Icon.ps1');
        if (existsSync(psScriptPath)) {
            exec(`powershell -NoProfile -ExecutionPolicy Bypass -File "${psScriptPath}"`, (err) => res(!err));
            return;
        }
        const icoPath = join(projectRoot, 'assets', 'spectra.ico');
        const exeOrCmd = existsSync(join(projectRoot, 'Spectra.exe'))
            ? join(projectRoot, 'Spectra.exe')
            : join(projectRoot, 'Spectra.cmd');
        const ps = `
$desktop = [System.Environment]::GetFolderPath('Desktop')
$wsh = New-Object -ComObject WScript.Shell
$sc = $wsh.CreateShortcut((Join-Path $desktop 'Spectra.lnk'))
$sc.TargetPath = '${exeOrCmd.replace(/'/g, "''")}'
$sc.WorkingDirectory = $env:USERPROFILE
$sc.Description = 'Spectra Workspace'
if (Test-Path '${icoPath.replace(/'/g, "''")}') { $sc.IconLocation = '${icoPath.replace(/'/g, "''")},0' }
$sc.Save()
`;
        const encoded = Buffer.from(ps, 'utf16le').toString('base64');
        exec(`powershell -NoProfile -ExecutionPolicy Bypass -EncodedCommand ${encoded}`, (err) => res(!err));
    });
}
function guiSystemPrompt(cfg) {
    const modeDesc = cfg.mode === 'turbo'
        ? 'TURBO mode: fenced shell commands run automatically inside the allowed folder.'
        : 'VISIBILITY mode: user reviews and executes commands manually.';
    let files = '';
    if (cfg.includeWorkspaceTree !== false) {
        const nodes = listWorkspaceFiles(cfg.workspace);
        if (nodes.length > 0) {
            files = `\n\nAllowed Working Folder: ${cfg.workspace}\nFiles:\n${nodes
                .slice(0, 40)
                .map(n => (n.isDir ? `${n.name}/` : n.name))
                .join('\n')}`;
        }
    }
    const extra = cfg.customInstructions?.trim() ? `\n\nInstructions:\n${cfg.customInstructions.trim()}` : '';
    return `You are Spectra, a coding and terminal automation engine.
Shell: ${cfg.shell}, OS: ${process.platform}. ${modeDesc}
Workspace rule: ONLY read, edit, or execute operations inside ${cfg.workspace}.
Safety rule: Always remain respectful and strictly avoid any profanity or vulgar language.
Wrap executable shell commands in fenced code blocks tagged with shell (${cfg.shell}, powershell, cmd, bash).
Put internal reasoning in <thinking>...</thinking> and steps in <plan>...</plan>.${files}${extra}`;
}
function readJsonBody(req) {
    return new Promise((resolveBody, rejectBody) => {
        let body = '';
        req.on('data', chunk => {
            body += chunk;
            if (body.length > 25_000_000)
                rejectBody(new Error('Payload too large'));
        });
        req.on('end', () => {
            try {
                resolveBody(body ? JSON.parse(body) : {});
            }
            catch (e) {
                rejectBody(e);
            }
        });
        req.on('error', rejectBody);
    });
}
function sendJson(res, status, data) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(data));
}
function sendSse(res, event, data) {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}
export function createGuiServer(cfg, projectRoot) {
    const resolvedRoot = projectRoot ?? getAppRoot();
    let chatId = newChatId();
    let history = [];
    let activeAbort = null;
    const buildStatePayload = async () => {
        const sync = await syncAccountWithFirestore(cfg);
        const guard = readGuardState(cfg);
        const providers = Object.entries(PROVIDERS).map(([id, def]) => ({
            id, name: def.name, defaultModel: def.defaultModel, models: def.models, requiresKey: def.requiresKey,
        }));
        const themes = Object.entries(THEMES).map(([id, def]) => ({ id, name: def.name }));
        const languages = ALL_LANGS.map(code => ({ code, name: LANG_NAMES[code] }));
        const chats = listChats().slice(0, 25).map(c => ({
            id: c.id, title: c.title, updated: c.updated, count: c.messages.length,
        }));
        return {
            config: cfg,
            providers,
            themes,
            languages,
            i18n: getDictionary(cfg.lang),
            rtl: RTL_LANGS.has(cfg.lang),
            chats,
            history,
            chatId,
            guard,
            account: {
                linked: sync.linked,
                email: sync.session?.email ?? '',
                uid: sync.session?.uid ?? '',
                blocked: sync.blocked,
                blockReason: sync.blockReason ?? '',
                adminMessage: sync.adminMessage ?? '',
                hasGiftedKey: Boolean(sync.session?.giftedApiKey),
            },
        };
    };
    return http.createServer(async (req, res) => {
        const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
        const path = urlObj.pathname;
        if (req.method === 'GET' && path === '/') {
            try {
                const html = loadGuiHtml(resolvedRoot);
                res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
                res.end(html);
            }
            catch (e) {
                const err = e;
                res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
                res.end(`Missing GUI file: ${err.message}`);
            }
            return;
        }
        if (req.method === 'GET' && path === '/api/state') {
            sendJson(res, 200, await buildStatePayload());
            return;
        }
        if (req.method === 'GET' && path === '/api/i18n') {
            const lang = (urlObj.searchParams.get('lang') || cfg.lang);
            sendJson(res, 200, { lang, i18n: getDictionary(lang), rtl: RTL_LANGS.has(lang) });
            return;
        }
        if (req.method === 'POST' && path === '/api/pick-dir') {
            const picked = await pickWorkspaceFolderDialog(cfg.workspace);
            if (picked) {
                cfg.workspace = resolve(picked);
                saveConfig(cfg);
            }
            sendJson(res, 200, { ok: Boolean(picked), workspace: cfg.workspace });
            return;
        }
        if (req.method === 'POST' && path === '/api/auth/link') {
            const flow = await startBrowserLinkFlow(cfg.lang);
            const state = await buildStatePayload();
            sendJson(res, 200, { ok: flow.ok, reason: flow.reason, state });
            return;
        }
        if (req.method === 'POST' && path === '/api/auth/logout') {
            clearSession();
            sendJson(res, 200, { ok: true, state: await buildStatePayload() });
            return;
        }
        if (req.method === 'GET' && path.startsWith('/api/chats/') && path.endsWith('/export')) {
            const id = path.slice('/api/chats/'.length, -'/export'.length);
            const session = loadChat(id);
            if (!session) {
                sendJson(res, 404, { error: 'Not found' });
                return;
            }
            res.writeHead(200, {
                'Content-Type': 'text/markdown; charset=utf-8',
                'Content-Disposition': `attachment; filename="spectra-${id}.md"`,
            });
            res.end(chatToMarkdown(session));
            return;
        }
        if (req.method === 'GET' && path.startsWith('/api/chats/')) {
            const id = path.replace('/api/chats/', '');
            const session = loadChat(id);
            if (session) {
                chatId = session.id;
                history = session.messages;
            }
            sendJson(res, 200, { chatId, messages: history });
            return;
        }
        if (req.method === 'DELETE' && path.startsWith('/api/chats/')) {
            const id = path.replace('/api/chats/', '');
            const ok = deleteChat(id);
            if (id === chatId) {
                chatId = newChatId();
                history = [];
            }
            sendJson(res, 200, { ok, chats: listChats().slice(0, 25) });
            return;
        }
        if (req.method === 'POST' && path === '/api/clear') {
            chatId = newChatId();
            history = [];
            sendJson(res, 200, { ok: true, chatId });
            return;
        }
        if (req.method === 'POST' && path === '/api/abort') {
            activeAbort?.abort();
            activeAbort = null;
            sendJson(res, 200, { ok: true });
            return;
        }
        if (req.method === 'POST' && path === '/api/test') {
            sendJson(res, 200, await testProviderConnection(cfg));
            return;
        }
        if (req.method === 'POST' && path === '/api/settings') {
            try {
                const patch = await readJsonBody(req);
                const guardBefore = readGuardState(cfg);
                if (patch.resetDefaults) {
                    Object.assign(cfg, defaultConfig());
                }
                else {
                    if (patch.apiKey !== undefined && patch.apiKey !== cfg.apiKey) {
                        patch.apiKeyUpdatedAt = new Date().toISOString();
                    }
                    Object.assign(cfg, sanitizeConfig({ ...cfg, ...patch }));
                }
                cfg.profanityStrikes = guardBefore.strikes;
                cfg.profanityBlocked = guardBefore.blocked;
                cfg.maxProfanityStrikes = guardBefore.maxStrikes;
                if (patch.workspace && existsSync(patch.workspace))
                    cfg.workspace = resolve(patch.workspace);
                setLang(cfg.lang);
                setTheme(cfg.theme);
                saveConfig(cfg);
                sendJson(res, 200, { ok: true, state: await buildStatePayload() });
            }
            catch {
                sendJson(res, 400, { ok: false, error: 'Invalid payload' });
            }
            return;
        }
        if (req.method === 'POST' && path === '/api/exec') {
            try {
                const { command, shell } = await readJsonBody(req);
                const targetShell = (['powershell', 'cmd', 'bash'].includes(shell) ? shell : cfg.shell);
                const result = await runCommand(command, targetShell, cfg.workspace, {
                    silent: true,
                    timeoutSec: cfg.timeoutSec ?? 120,
                });
                sendJson(res, 200, {
                    stdout: result.stdout,
                    stderr: result.stderr,
                    exitCode: result.exitCode,
                    durationMs: result.durationMs,
                    output: result.stdout + (result.stderr ? '\n' + result.stderr : ''),
                });
            }
            catch (err) {
                const e = err;
                sendJson(res, 500, { output: e.message, exitCode: 1 });
            }
            return;
        }
        if (req.method === 'POST' && path === '/api/chat/stream') {
            res.writeHead(200, {
                'Content-Type': 'text/event-stream; charset=utf-8',
                'Cache-Control': 'no-cache, no-transform',
                Connection: 'keep-alive',
            });
            try {
                const { message, attachments } = await readJsonBody(req);
                const userText = String(message ?? '');
                const sync = await syncAccountWithFirestore(cfg);
                if (!sync.linked) {
                    sendSse(res, 'error', { message: t('auth_declined') });
                    res.end();
                    return;
                }
                if (sync.blocked) {
                    sendSse(res, 'admin_block', { message: t('admin_blocked', sync.blockReason || 'Blocked') });
                    res.end();
                    return;
                }
                const guardCheck = checkUserMessage(userText, cfg, 'gui');
                if (!guardCheck.allowed) {
                    const reasonLabel = guardCheck.category ? t(`guard_reason_${guardCheck.category}`) : '';
                    const msg = guardCheck.blocked
                        ? t('guard_blocked', guardCheck.strikes, guardCheck.maxStrikes)
                        : t('guard_warning', guardCheck.strikes, guardCheck.maxStrikes);
                    sendSse(res, 'guard', {
                        blocked: guardCheck.blocked,
                        strikes: guardCheck.strikes,
                        maxStrikes: guardCheck.maxStrikes,
                        reasonLabel,
                        lockPath: guardCheck.state.lockPath,
                        message: msg,
                    });
                    res.end();
                    return;
                }
                sendSse(res, 'stage', { stage: 'context', label: t('thinking_context'), detail: cfg.workspace });
                const mappedAtts = (Array.isArray(attachments) ? attachments : []).map((a) => {
                    if (a.type === 'image' && typeof a.dataUrl === 'string') {
                        const [meta, b64] = a.dataUrl.split(',');
                        const mime = meta?.match(/data:(.*?);/)?.[1] ?? 'image/png';
                        return { type: 'image', name: a.name, path: a.name, mimeType: mime, dataBase64: b64 };
                    }
                    return {
                        type: 'file',
                        name: a.name,
                        path: a.name,
                        textContent: `[File: ${a.name}]\n${String(a.dataUrl ?? '').slice(0, 30000)}`,
                    };
                });
                history.push({
                    role: 'user',
                    content: userText,
                    timestamp: new Date().toISOString(),
                    attachments: mappedAtts.length > 0 ? mappedAtts : undefined,
                });
                activeAbort = new AbortController();
                sendSse(res, 'stage', { stage: 'connecting', label: t('thinking_deep'), detail: cfg.model });
                let thinkingStarted = false;
                let writingStarted = false;
                const sysMsg = { role: 'system', content: guiSystemPrompt(cfg) };
                const resp = await callApi(cfg, [sysMsg, ...history], {
                    onThinking: (chunk) => {
                        if (!thinkingStarted) {
                            thinkingStarted = true;
                            sendSse(res, 'stage', { stage: 'thinking', label: t('thinking_deep'), detail: cfg.model });
                        }
                        sendSse(res, 'thinking', { chunk });
                    },
                    onContent: (chunk) => {
                        if (!writingStarted) {
                            writingStarted = true;
                            sendSse(res, 'stage', { stage: 'writing', label: t('thinking_coding'), detail: cfg.model });
                        }
                        sendSse(res, 'token', { chunk });
                    },
                }, activeAbort.signal);
                activeAbort = null;
                if (resp.error) {
                    history.pop();
                    sendSse(res, 'error', { message: resp.content });
                    res.end();
                    return;
                }
                history.push({
                    role: 'assistant',
                    content: resp.content,
                    thinking: resp.thinking,
                    timestamp: new Date().toISOString(),
                });
                if (cfg.autoSaveChats)
                    saveChat(chatId, history, cfg.provider, cfg.model, cfg.maxHistorySize);
                const reasoning = extractReasoning(resp.content, resp.thinking ?? '');
                const clean = cleanResponse(resp.content);
                const commands = extractCommands(clean || resp.content);
                let termOutput = '';
                if (cfg.mode === 'turbo' && commands.length > 0) {
                    for (let i = 0; i < commands.length; i++) {
                        const cmd = commands[i];
                        if (cfg.confirmDangerous && isDangerousCommand(cmd.code))
                            continue;
                        sendSse(res, 'stage', { stage: 'executing', label: t('thinking_executing', cmd.shell), detail: cmd.code.slice(0, 50) });
                        const execRes = await runCommand(cmd.code, cmd.shell, cfg.workspace, {
                            silent: true,
                            timeoutSec: cfg.timeoutSec ?? 120,
                            onStdout: (chunk) => sendSse(res, 'exec_output', { index: i, chunk }),
                            onStderr: (chunk) => sendSse(res, 'exec_output', { index: i, chunk }),
                        });
                        termOutput += `$ ${cmd.code}\n${execRes.stdout}${execRes.stderr ? '\n' + execRes.stderr : ''}\n`;
                    }
                }
                sendSse(res, 'complete', {
                    chatId,
                    reply: clean || resp.content,
                    thinking: reasoning.thinking,
                    plan: reasoning.plan,
                    commands,
                    termOutput,
                    model: resp.model ?? cfg.model,
                    elapsedMs: resp.elapsedMs,
                    guard: readGuardState(cfg),
                    chats: listChats().slice(0, 25).map(c => ({
                        id: c.id, title: c.title, updated: c.updated, count: c.messages.length,
                    })),
                });
            }
            catch (err) {
                const e = err;
                sendSse(res, 'error', { message: e.message ?? String(err) });
            }
            res.end();
            return;
        }
        res.writeHead(404);
        res.end('Not found');
    });
}
export function launchGui(cfg, projectRoot) {
    if (activeServer && activeUrl) {
        console.log(`\n  ${th('success', '+')} Spectra Studio running at ${th('primary', activeUrl)}\n`);
        openBrowserWindow(activeUrl);
        return;
    }
    const server = createGuiServer(cfg, projectRoot);
    server.on('error', (err) => {
        console.error(`\n  ${th('error', 'x')} Studio error: ${err.message}\n`);
    });
    server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        activeServer = server;
        activeUrl = `http://127.0.0.1:${addr.port}`;
        console.log(`\n  ${th('success', '+')} Spectra Studio running at ${th('primary', activeUrl)}\n`);
        openBrowserWindow(activeUrl);
    });
}
//# sourceMappingURL=gui.js.map