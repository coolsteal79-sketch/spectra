import * as readline from 'node:readline';
import { existsSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { getAppRoot } from './paths.js';
import { clearSession, loadSession, startBrowserLinkFlow, syncAccountWithFirestore } from './account.js';
import { callApi, testProviderConnection } from './api.js';
import { isInsideWorkspace, listWorkspaceFiles, loadAttachment } from './attachments.js';
import { chatToMarkdown, deleteChat, listChats, newChatId, saveChat } from './chats.js';
import { defaultConfig, getConfigFile, PROVIDERS, saveConfig } from './config.js';
import { formatResult, isDangerousCommand, resultToContext, runCommand, stopExecution } from './executor.js';
import { checkUserMessage, readGuardState } from './guard.js';
import { renderStyledMarkdown } from './highlight.js';
import { ALL_LANGS, LANG_NAMES, setLang, t } from './i18n.js';
import { cleanResponse, displayReasoning, extractCommands, extractReasoning } from './planner.js';
import { animateLogo, box, c, getLogo, playBell, promptPrefix, selectMenu, separator, setTheme, THEMES, th, ThinkingHUD, } from './ui.js';
import { createDesktopShortcut, launchGui } from './gui.js';
const SLASH_COMMANDS = [
    '/help', '/mode', '/shell', '/dir', '/key', '/model',
    '/lang', '/theme', '/style', '/settings', '/status', '/files',
    '/chats', '/export', '/new', '/clear', '/test',
    '/gui', '/attach', '/logout', '/exit',
];
function ask(rl, q) {
    return new Promise(r => rl.question(q, a => r(a.trim())));
}
function printGuardBox(blocked, strikes, maxStrikes, category, lockPath) {
    const reasonText = category ? t(`guard_reason_${category}`) : '';
    const title = blocked ? 'WINDOWS GUARD LOCKED' : 'WINDOWS GUARD WARNING';
    const msg = blocked
        ? t('guard_blocked', strikes, maxStrikes)
        : t('guard_warning', strikes, maxStrikes);
    const lines = [
        blocked ? th('error', c.bold(msg)) : th('warning', c.bold(msg)),
        ...(reasonText ? [`${th('muted', 'Reason:')} ${th('accent', reasonText)}`] : []),
        `${th('muted', t('guard_lock_file', lockPath))}`,
    ];
    console.log('');
    console.log(box(title, lines, 82));
    console.log('');
}
function buildSystemPrompt(cfg) {
    const modeDesc = cfg.mode === 'turbo'
        ? 'TURBO mode: fenced shell commands execute automatically inside the allowed folder.'
        : 'VISIBILITY mode: user confirms each fenced shell command before execution.';
    let filesContext = '';
    if (cfg.includeWorkspaceTree !== false) {
        const nodes = listWorkspaceFiles(cfg.workspace);
        if (nodes.length > 0) {
            filesContext = `\n\nAllowed Working Folder: ${cfg.workspace}\nFiles:\n${nodes
                .slice(0, 45)
                .map(n => (n.isDir ? `${n.name}/` : n.name))
                .join('\n')}`;
        }
    }
    const extra = cfg.customInstructions?.trim()
        ? `\n\nUser Instructions:\n${cfg.customInstructions.trim()}`
        : '';
    return `You are Spectra, a coding and terminal automation engine.
Shell: ${cfg.shell}, OS: ${process.platform}.
${modeDesc}
Workspace rule: ONLY read, modify, or operate on files inside the allowed working folder (${cfg.workspace}). Never access parent or external directories.
Safety rule: Always remain respectful and strictly avoid any profanity or vulgar language.

Rules:
- Wrap executable shell commands in fenced code blocks tagged with shell (${cfg.shell}, powershell, cmd, bash).
- Place internal reasoning inside <thinking>...</thinking> and numbered steps inside <plan>...</plan>.${filesContext}${extra}`;
}
export async function runSetup(rl, cfg) {
    await animateLogo();
    cfg.lang = await selectMenu(t('setup_lang'), ALL_LANGS.map(code => ({ label: LANG_NAMES[code], value: code })), ALL_LANGS.indexOf(cfg.lang));
    setLang(cfg.lang);
    const providerKeys = Object.keys(PROVIDERS);
    cfg.provider = await selectMenu(t('setup_provider'), providerKeys.map(k => ({ label: PROVIDERS[k].name, value: k })), providerKeys.indexOf(cfg.provider));
    cfg.model = PROVIDERS[cfg.provider].defaultModel;
    if (PROVIDERS[cfg.provider].requiresKey && !cfg.apiKey) {
        const keyInput = await ask(rl, `  ${t('setup_key')}`);
        if (keyInput) {
            cfg.apiKey = keyInput;
            cfg.apiKeyUpdatedAt = new Date().toISOString();
        }
    }
    const models = PROVIDERS[cfg.provider].models;
    const modelChoice = await selectMenu('Select Profile', [
        ...models.map(m => ({ label: m, value: m })),
        { label: 'Custom...', value: '__custom__' },
    ]);
    if (modelChoice === '__custom__') {
        const cm = await ask(rl, `  ${t('setup_model', cfg.model)}`);
        if (cm)
            cfg.model = cm;
    }
    else {
        cfg.model = modelChoice;
    }
    const wsInput = await ask(rl, `  ${t('setup_workspace')}`);
    if (wsInput && existsSync(resolve(wsInput)))
        cfg.workspace = resolve(wsInput);
    cfg.mode = await selectMenu('Execution Mode', [
        { label: 'VISIBILITY', value: 'visibility', hint: 'Confirm each command' },
        { label: 'TURBO', value: 'turbo', hint: 'Auto-execute commands' },
    ], 0);
    saveConfig(cfg);
    console.log(`\n  ${th('success', '+')} ${t('setup_done')}\n`);
    return cfg;
}
export async function ensureSpectraActivated(cfg) {
    let session = loadSession();
    if (!session) {
        console.log(`\n  ${th('accent', '*')} ${t('auth_required')}`);
        const flow = await startBrowserLinkFlow(cfg.lang);
        if (!flow.ok || !flow.session) {
            console.log(`  ${th('error', 'x')} ${t('auth_declined')}\n`);
            return false;
        }
        session = flow.session;
        console.log(`  ${th('success', '+')} ${t('auth_activated', session.email)}\n`);
    }
    const sync = await syncAccountWithFirestore(cfg);
    if (!sync.linked) {
        console.log(`\n  ${th('error', 'x')} ${t('auth_declined')}\n`);
        return false;
    }
    if (sync.blocked) {
        console.log(`\n  ${th('error', 'x')} ${t('admin_blocked', sync.blockReason || 'Blocked')}\n`);
        return false;
    }
    if (sync.keyRevoked) {
        console.log(`\n  ${th('warning', '!')} ${t('admin_key_revoked')}\n`);
    }
    if (sync.giftedApplied) {
        console.log(`\n  ${th('success', '+')} ${t('admin_key_gifted')}\n`);
    }
    if (sync.adminMessage) {
        console.log('');
        console.log(box('Administrator Notice', [th('accent', sync.adminMessage)], 74));
        console.log('');
    }
    return true;
}
export async function startRepl(cfg) {
    setLang(cfg.lang);
    setTheme(cfg.theme);
    const session = loadSession();
    const guard = readGuardState(cfg);
    console.log(getLogo());
    console.log(separator());
    console.log(`  ${th('muted', 'Spectra ID:')} ${th('accent', session?.email ?? 'unlinked')}`);
    console.log(`  ${th('muted', 'Provider:')}   ${th('primary', PROVIDERS[cfg.provider]?.name ?? cfg.provider)} (${th('accent', cfg.model)})`);
    console.log(`  ${th('muted', 'Folder:')}     ${th('primary', cfg.workspace)}`);
    console.log(`  ${th('muted', 'Guard:')}      ${guard.blocked
        ? th('error', `LOCKED (${guard.strikes}/${guard.maxStrikes})`)
        : guard.strikes > 0
            ? th('warning', `${guard.strikes}/${guard.maxStrikes} strikes`)
            : th('success', `Protected (0/${guard.maxStrikes})`)}`);
    console.log(separator());
    if (guard.blocked) {
        printGuardBox(true, guard.strikes, guard.maxStrikes, guard.blockedReason, guard.lockPath);
    }
    else {
        console.log(`  ${th('muted', `${t('cmd_stop')} · /help · /gui`)}\n`);
    }
    let chatId = newChatId();
    let messages = [];
    let pendingAttachments = [];
    let abortController = null;
    const hud = new ThinkingHUD();
    const completer = (line) => {
        if (line.startsWith('/')) {
            const hits = SLASH_COMMANDS.filter(cmd => cmd.startsWith(line.toLowerCase()));
            return [hits.length ? hits : SLASH_COMMANDS, line];
        }
        const atIdx = line.lastIndexOf('@');
        if (atIdx !== -1) {
            const token = line.slice(atIdx + 1);
            const files = listWorkspaceFiles(cfg.workspace)
                .filter(f => f.name.toLowerCase().startsWith(token.toLowerCase()))
                .map(f => '@' + f.path);
            return [files, '@' + token];
        }
        return [[], line];
    };
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
        terminal: true,
        completer,
    });
    rl.on('SIGINT', () => {
        if (abortController) {
            abortController.abort();
            abortController = null;
            hud.stop();
            console.log(`\n  ${th('warning', t('exec_stopped'))}`);
        }
        else {
            stopExecution();
        }
    });
    const getPrompt = () => promptPrefix(cfg.mode, cfg.shell, basename(cfg.workspace) || cfg.workspace);
    async function openSettingsMenu() {
        let stay = true;
        while (stay) {
            const item = await selectMenu(t('config_title'), [
                { label: 'Provider', value: 'provider', hint: cfg.provider },
                { label: 'API Key', value: 'apiKey', hint: cfg.apiKey ? '****' + cfg.apiKey.slice(-4) : 'Not set' },
                { label: 'Profile / Model', value: 'model', hint: cfg.model },
                { label: 'Allowed Working Folder', value: 'workspace', hint: cfg.workspace },
                { label: 'Execution Mode', value: 'mode', hint: cfg.mode },
                { label: 'Shell', value: 'shell', hint: cfg.shell },
                { label: 'Language', value: 'lang', hint: LANG_NAMES[cfg.lang] },
                { label: 'Theme', value: 'theme', hint: THEMES[cfg.theme]?.name },
                { label: 'Process View Style', value: 'style', hint: cfg.thinkingStyle },
                { label: 'Temperature', value: 'temp', hint: String(cfg.temperature) },
                { label: 'Confirm Dangerous Commands', value: 'danger', hint: cfg.confirmDangerous ? 'ON' : 'OFF' },
                { label: 'Sound Effects', value: 'sound', hint: cfg.soundEffects ? 'ON' : 'OFF' },
                { label: 'Reset Preferences', value: 'reset', hint: 'Preserves Guard & Account' },
                { label: '<- Back', value: 'back' },
            ]);
            if (item === 'back')
                stay = false;
            else if (item === 'provider') {
                const pKeys = Object.keys(PROVIDERS);
                cfg.provider = await selectMenu('Provider', pKeys.map(k => ({ label: PROVIDERS[k].name, value: k })), pKeys.indexOf(cfg.provider));
                cfg.model = PROVIDERS[cfg.provider].defaultModel;
            }
            else if (item === 'apiKey') {
                const k = await ask(rl, `  ${t('setup_key')}`);
                if (k) {
                    cfg.apiKey = k;
                    cfg.apiKeyUpdatedAt = new Date().toISOString();
                }
            }
            else if (item === 'model') {
                const ms = PROVIDERS[cfg.provider].models;
                const m = await selectMenu('Profile', [...ms.map(x => ({ label: x, value: x })), { label: 'Custom...', value: '__c__' }]);
                cfg.model = m === '__c__' ? ((await ask(rl, '  Model: ')) || cfg.model) : m;
            }
            else if (item === 'workspace') {
                const p = await ask(rl, `  ${t('setup_workspace')}`);
                if (p && existsSync(resolve(p)))
                    cfg.workspace = resolve(p);
            }
            else if (item === 'mode') {
                cfg.mode = cfg.mode === 'turbo' ? 'visibility' : 'turbo';
            }
            else if (item === 'shell') {
                cfg.shell = await selectMenu('Shell', [
                    { label: 'PowerShell', value: 'powershell' },
                    { label: 'CMD', value: 'cmd' },
                    { label: 'Bash', value: 'bash' },
                ]);
            }
            else if (item === 'lang') {
                cfg.lang = await selectMenu(t('setup_lang'), ALL_LANGS.map(l => ({ label: LANG_NAMES[l], value: l })), ALL_LANGS.indexOf(cfg.lang));
                setLang(cfg.lang);
            }
            else if (item === 'theme') {
                const tKeys = Object.keys(THEMES);
                cfg.theme = await selectMenu('Theme', tKeys.map(k => ({ label: THEMES[k].name, value: k })), tKeys.indexOf(cfg.theme));
                setTheme(cfg.theme);
            }
            else if (item === 'style') {
                cfg.thinkingStyle = await selectMenu('View Style', [
                    { label: 'HUD', value: 'hud' },
                    { label: 'Stream', value: 'stream' },
                    { label: 'Minimal', value: 'minimal' },
                ]);
            }
            else if (item === 'temp') {
                const n = parseFloat(await ask(rl, `  Temperature (0.0 - 2.0, current ${cfg.temperature}): `));
                if (!Number.isNaN(n) && n >= 0 && n <= 2)
                    cfg.temperature = n;
            }
            else if (item === 'danger')
                cfg.confirmDangerous = !cfg.confirmDangerous;
            else if (item === 'sound')
                cfg.soundEffects = !cfg.soundEffects;
            else if (item === 'reset') {
                const gs = readGuardState(cfg);
                Object.assign(cfg, defaultConfig(), { profanityStrikes: gs.strikes, profanityBlocked: gs.blocked });
                setLang(cfg.lang);
                setTheme(cfg.theme);
            }
            saveConfig(cfg);
        }
    }
    async function handleCommand(input) {
        const parts = input.split(/\s+/);
        const cmd = parts[0].toLowerCase();
        const arg = parts.slice(1).join(' ');
        switch (cmd) {
            case '/help': {
                const keys = [
                    'cmd_help', 'cmd_mode', 'cmd_shell', 'cmd_dir', 'cmd_key', 'cmd_model',
                    'cmd_lang', 'cmd_theme', 'cmd_style', 'cmd_settings', 'cmd_status', 'cmd_files',
                    'cmd_chats', 'cmd_export', 'cmd_new', 'cmd_clear', 'cmd_gui', 'cmd_logout',
                    'cmd_stop', 'cmd_bang', 'cmd_exit',
                ];
                console.log('');
                console.log(box('Commands', keys.map(k => `  ${t(k)}`), 76));
                console.log('');
                return true;
            }
            case '/mode': {
                cfg.mode = cfg.mode === 'turbo' ? 'visibility' : 'turbo';
                saveConfig(cfg);
                console.log(`\n  ${th('success', '+')} ${t('mode_switched', cfg.mode.toUpperCase())}\n`);
                return true;
            }
            case '/shell': {
                const map = { ps: 'powershell', powershell: 'powershell', cmd: 'cmd', sh: 'bash', bash: 'bash' };
                if (arg && map[arg.toLowerCase()])
                    cfg.shell = map[arg.toLowerCase()];
                else {
                    const shells = ['powershell', 'cmd', 'bash'];
                    cfg.shell = shells[(shells.indexOf(cfg.shell) + 1) % shells.length];
                }
                saveConfig(cfg);
                console.log(`\n  ${th('success', '+')} ${t('shell_switched', cfg.shell)}\n`);
                return true;
            }
            case '/dir': {
                const target = arg ? resolve(arg) : await ask(rl, `  ${t('setup_workspace')}`);
                if (target && existsSync(resolve(target))) {
                    cfg.workspace = resolve(target);
                    saveConfig(cfg);
                    console.log(`\n  ${th('success', '+')} ${t('workspace_set', cfg.workspace)}\n`);
                }
                else if (target) {
                    console.log(`\n  ${th('error', 'x')} ${t('workspace_invalid')}\n`);
                }
                return true;
            }
            case '/key': {
                const pKeys = Object.keys(PROVIDERS);
                cfg.provider = await selectMenu(t('setup_provider'), pKeys.map(k => ({ label: PROVIDERS[k].name, value: k })), pKeys.indexOf(cfg.provider));
                cfg.model = PROVIDERS[cfg.provider].defaultModel;
                const k = await ask(rl, `  ${t('setup_key')}`);
                if (k) {
                    cfg.apiKey = k;
                    cfg.apiKeyUpdatedAt = new Date().toISOString();
                }
                saveConfig(cfg);
                console.log(`  ${th('success', '+')} ${cfg.provider} / ${cfg.model}\n`);
                return true;
            }
            case '/model': {
                if (arg)
                    cfg.model = arg;
                else {
                    const ms = PROVIDERS[cfg.provider].models;
                    const m = await selectMenu('Select Profile', [...ms.map(x => ({ label: x, value: x })), { label: 'Custom...', value: '__c__' }]);
                    cfg.model = m === '__c__' ? ((await ask(rl, `  ${t('setup_model', cfg.model)}`)) || cfg.model) : m;
                }
                saveConfig(cfg);
                console.log(`  ${th('success', '+')} ${cfg.model}\n`);
                return true;
            }
            case '/lang': {
                cfg.lang = await selectMenu(t('setup_lang'), ALL_LANGS.map(l => ({ label: LANG_NAMES[l], value: l })), ALL_LANGS.indexOf(cfg.lang));
                setLang(cfg.lang);
                saveConfig(cfg);
                console.log(`  ${th('success', '+')} ${LANG_NAMES[cfg.lang]}\n`);
                return true;
            }
            case '/theme': {
                const tKeys = Object.keys(THEMES);
                cfg.theme = await selectMenu('Theme', tKeys.map(k => ({ label: THEMES[k].name, value: k })), tKeys.indexOf(cfg.theme));
                setTheme(cfg.theme);
                saveConfig(cfg);
                console.log(getLogo());
                return true;
            }
            case '/style': {
                cfg.thinkingStyle = await selectMenu('View Style', [
                    { label: 'HUD', value: 'hud' },
                    { label: 'Stream', value: 'stream' },
                    { label: 'Minimal', value: 'minimal' },
                ]);
                saveConfig(cfg);
                console.log(`  ${th('success', '+')} ${t('style_switched', cfg.thinkingStyle)}\n`);
                return true;
            }
            case '/settings': {
                await openSettingsMenu();
                return true;
            }
            case '/status': {
                const sync = await syncAccountWithFirestore(cfg);
                const gs = readGuardState(cfg);
                console.log('');
                console.log(box('Spectra Status', [
                    `Account:   ${th('accent', sync.session?.email ?? 'unlinked')} (${sync.linked ? 'linked' : 'unlinked'})`,
                    `Blocked:   ${sync.blocked ? th('error', sync.blockReason || 'YES') : th('success', 'NO')}`,
                    `Folder:    ${th('primary', cfg.workspace)}`,
                    `Config:    ${th('muted', getConfigFile())}`,
                    `Guard:     ${gs.blocked ? th('error', `LOCKED (${gs.strikes}/2)`) : th('success', `${gs.strikes}/2`)}`,
                    `Lock File: ${th('muted', gs.lockPath)}`,
                ], 76));
                console.log('');
                return true;
            }
            case '/test': {
                const res = await testProviderConnection(cfg);
                console.log(res.ok ? `\n  ${th('success', '+')} ${res.message}\n` : `\n  ${th('error', 'x')} ${res.message}\n`);
                return true;
            }
            case '/files': {
                const nodes = listWorkspaceFiles(cfg.workspace);
                console.log('');
                console.log(box(`Working Folder: ${cfg.workspace}`, nodes.slice(0, 30).map(n => n.isDir ? `  ${th('accent', '[dir]')} ${th('primary', n.name)}` : `  ${th('muted', '     ')} ${n.name}`), 74));
                console.log('');
                return true;
            }
            case '/chats': {
                const chats = listChats();
                if (chats.length === 0) {
                    console.log(`\n  ${th('muted', t('chat_none'))}\n`);
                    return true;
                }
                const picked = await selectMenu('Saved Sessions', [
                    ...chats.slice(0, 15).map(ch => ({ label: ch.title, value: ch.id })),
                    { label: '<- Cancel', value: '__cancel__' },
                ]);
                if (picked !== '__cancel__') {
                    const action = await selectMenu('Action', [
                        { label: 'Load', value: 'load' },
                        { label: 'Delete', value: 'delete' },
                        { label: '<- Cancel', value: 'cancel' },
                    ]);
                    const found = chats.find(c => c.id === picked);
                    if (action === 'load' && found) {
                        chatId = found.id;
                        messages = [...found.messages];
                        console.log(`  ${th('success', '+')} ${t('chat_loaded', found.title)}\n`);
                    }
                    else if (action === 'delete') {
                        deleteChat(picked);
                    }
                }
                return true;
            }
            case '/export': {
                const sessionObj = {
                    id: chatId,
                    title: messages[0]?.content.slice(0, 60) || 'Spectra Session',
                    created: new Date().toISOString(),
                    updated: new Date().toISOString(),
                    provider: cfg.provider,
                    model: cfg.model,
                    messages,
                };
                const outPath = join(cfg.workspace, `spectra-session-${chatId}.md`);
                writeFileSync(outPath, chatToMarkdown(sessionObj), 'utf-8');
                console.log(`\n  ${th('success', '+')} ${t('chat_exported', outPath)}\n`);
                return true;
            }
            case '/new': {
                chatId = newChatId();
                messages = [];
                console.log(`\n  ${th('success', '+')} ${t('chat_new')}\n`);
                return true;
            }
            case '/clear': {
                messages = [];
                console.clear();
                console.log(getLogo());
                return true;
            }
            case '/attach': {
                if (!arg)
                    return true;
                const att = loadAttachment(arg, cfg.workspace);
                if (att) {
                    pendingAttachments.push(att);
                    console.log(`\n  ${th('success', '+')} Attached: ${att.name}\n`);
                }
                else {
                    console.log(`\n  ${th('error', 'x')} ${t('workspace_denied')}\n`);
                }
                return true;
            }
            case '/shortcut': {
                await createDesktopShortcut(getAppRoot());
                console.log(`\n  ${th('success', '+')} Shortcuts updated.\n`);
                return true;
            }
            case '/gui': {
                launchGui(cfg, getAppRoot());
                return true;
            }
            case '/logout': {
                clearSession();
                console.log('\n  Spectra ID unlinked. Exiting...\n');
                rl.close();
                process.exit(0);
            }
            case 'exit':
            case 'quit':
            case '/exit':
            case '/quit': {
                rl.close();
                process.exit(0);
            }
            default:
                return false;
        }
    }
    async function executeCommand(command, shell, autoApproved) {
        let approveAll = autoApproved;
        if (cfg.confirmDangerous && isDangerousCommand(command)) {
            console.log('');
            console.log(box('DANGEROUS COMMAND', [th('error', command)], 76));
            const ans = await ask(rl, `  ${t('exec_danger_confirm')}`);
            if (ans.toLowerCase() !== 'yes')
                return { ctx: '[Declined]', approveAll: false };
        }
        else if (cfg.mode === 'visibility' && !approveAll) {
            console.log('');
            console.log(box(shell.toUpperCase(), [th('primary', command)], 76));
            const answer = (await ask(rl, `  ${t('exec_confirm', shell)}`)).toLowerCase();
            if (answer === 'n')
                return { ctx: '[Declined]', approveAll };
            if (answer === 'a')
                approveAll = true;
            if (answer === 'e') {
                const edited = await ask(rl, '  > ');
                if (edited)
                    command = edited;
            }
            if (answer === 's') {
                const shells = ['powershell', 'cmd', 'bash'];
                shell = shells[(shells.indexOf(shell) + 1) % shells.length];
            }
        }
        else {
            console.log(`\n  ${th('warning', '>')} ${th('muted', shell + ':')} ${th('primary', command)}`);
        }
        console.log(separator(t('exec_running', shell)));
        const result = await runCommand(command, shell, cfg.workspace, {
            signal: abortController?.signal,
            timeoutSec: cfg.timeoutSec ?? 120,
        });
        console.log(formatResult(result));
        console.log('');
        return { ctx: resultToContext(result, command, shell), approveAll };
    }
    async function agentLoop(userMessage) {
        const sync = await syncAccountWithFirestore(cfg);
        if (!sync.linked) {
            console.log(`\n  ${th('error', 'x')} ${t('auth_declined')}\n`);
            return;
        }
        if (sync.blocked) {
            console.log(`\n  ${th('error', 'x')} ${t('admin_blocked', sync.blockReason || 'Blocked')}\n`);
            return;
        }
        if (sync.keyRevoked)
            console.log(`\n  ${th('warning', '!')} ${t('admin_key_revoked')}\n`);
        if (sync.giftedApplied)
            console.log(`\n  ${th('success', '+')} ${t('admin_key_gifted')}\n`);
        const check = checkUserMessage(userMessage, cfg, 'cli');
        if (!check.allowed) {
            playBell(cfg.soundEffects);
            printGuardBox(check.blocked, check.strikes, check.maxStrikes, check.category, check.state.lockPath);
            return;
        }
        const atMatches = userMessage.match(/@([^\s]+)/g);
        if (atMatches) {
            for (const m of atMatches) {
                const target = resolve(cfg.workspace, m.slice(1));
                if (!isInsideWorkspace(cfg.workspace, target)) {
                    console.log(`  ${th('error', 'x')} ${t('workspace_denied')}`);
                    continue;
                }
                const att = loadAttachment(m.slice(1), cfg.workspace);
                if (att) {
                    pendingAttachments.push(att);
                    console.log(`  ${th('muted', `Attached: ${att.name}`)}`);
                }
            }
        }
        const sysMsg = { role: 'system', content: buildSystemPrompt(cfg) };
        messages.push({
            role: 'user',
            content: userMessage,
            timestamp: cfg.showTimestamps ? new Date().toISOString() : undefined,
            attachments: pendingAttachments.length > 0 ? [...pendingAttachments] : undefined,
        });
        pendingAttachments = [];
        let steps = 0;
        let continueLoop = true;
        while (continueLoop && steps < cfg.maxSteps) {
            steps++;
            continueLoop = false;
            abortController = new AbortController();
            hud.start(t('thinking_context'), cfg.thinkingStyle);
            const startTime = Date.now();
            const phaseTimer = setInterval(() => {
                const ms = Date.now() - startTime;
                if (ms > 6000)
                    hud.updatePhase(t('thinking_reviewing'));
                else if (ms > 3000)
                    hud.updatePhase(t('thinking_coding'));
                else if (ms > 1000)
                    hud.updatePhase(t('thinking_deep'));
            }, 400);
            let firstContent = true;
            const resp = await callApi(cfg, [sysMsg, ...messages], {
                onThinking: (chunk) => {
                    hud.updatePhase(t('thinking_deep'));
                    hud.pushThought(chunk);
                },
                onContent: (chunk) => {
                    if (firstContent) {
                        clearInterval(phaseTimer);
                        hud.stop();
                        console.log('');
                        firstContent = false;
                    }
                    process.stdout.write(chunk);
                },
            }, abortController.signal);
            clearInterval(phaseTimer);
            hud.stop();
            if (resp.error) {
                messages.pop();
                console.log(`  ${th('error', 'x')} ${resp.content}\n`);
                return;
            }
            if (firstContent && resp.content) {
                console.log('');
                console.log(renderStyledMarkdown(cleanResponse(resp.content), cfg.codeHighlighting));
            }
            console.log('');
            abortController = null;
            const clean = cleanResponse(resp.content);
            messages.push({
                role: 'assistant',
                content: resp.content,
                thinking: resp.thinking,
                timestamp: cfg.showTimestamps ? new Date().toISOString() : undefined,
            });
            const reasoning = extractReasoning(resp.content, resp.thinking ?? '');
            if (cfg.showReasoning && (reasoning.thinking || reasoning.plan.length > 0)) {
                displayReasoning(reasoning);
            }
            const commands = extractCommands(clean || resp.content);
            if (commands.length > 0) {
                const execResults = [];
                let approveAll = false;
                for (const cmd of commands) {
                    const res = await executeCommand(cmd.code, cmd.shell, approveAll);
                    approveAll = res.approveAll;
                    execResults.push(res.ctx);
                    if (res.ctx.includes('Declined'))
                        break;
                }
                if (execResults.length > 0 && !execResults.some(r => r.includes('Declined'))) {
                    messages.push({
                        role: 'user',
                        content: `[Command output]\n\n${execResults.join('\n\n---\n\n')}\n\nContinue if needed or summarize.`,
                    });
                    continueLoop = true;
                }
            }
        }
        playBell(cfg.soundEffects);
        if (cfg.autoSaveChats) {
            saveChat(chatId, messages, cfg.provider, cfg.model, cfg.maxHistorySize);
        }
    }
    const prompt = () => {
        rl.question(getPrompt(), async (input) => {
            const trimmed = input.trim();
            if (!trimmed) {
                prompt();
                return;
            }
            if (trimmed.startsWith('!')) {
                const cmd = trimmed.slice(1).trim();
                if (cmd) {
                    console.log(separator(t('exec_running', cfg.shell)));
                    const result = await runCommand(cmd, cfg.shell, cfg.workspace, { timeoutSec: cfg.timeoutSec });
                    console.log(formatResult(result));
                    console.log('');
                }
                prompt();
                return;
            }
            if (trimmed.startsWith('/') || trimmed === 'exit' || trimmed === 'quit') {
                const handled = await handleCommand(trimmed);
                if (handled) {
                    prompt();
                    return;
                }
            }
            try {
                await agentLoop(trimmed);
            }
            catch (err) {
                const error = err;
                console.log(`\n  ${th('error', 'x')} ${error.message ?? String(err)}\n`);
            }
            prompt();
        });
    };
    prompt();
}
//# sourceMappingURL=cli.js.map