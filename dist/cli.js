// ─── Spectra — Interactive Terminal REPL (Live HUD, 35+ Settings, Guard) ─────
import * as readline from 'node:readline';
import { existsSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { callApi, testProviderConnection } from './api.js';
import { listWorkspaceFiles, loadAttachment } from './attachments.js';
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
    '/chats', '/export', '/new', '/clear', '/config', '/test',
    '/gui', '/attach', '/shortcut', '/exit',
];
function ask(rl, q) {
    return new Promise(r => rl.question(q, a => r(a.trim())));
}
function printGuardBox(blocked, strikes, maxStrikes, category, lockPath) {
    const reasonText = category ? t(`guard_reason_${category}`) : '';
    const title = blocked ? '🔒 WINDOWS GUARD LOCKED' : '⚠ WINDOWS GUARD WARNING';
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
        ? 'TURBO mode: fenced shell commands run automatically.'
        : cfg.mode === 'dry-run'
            ? 'DRY-RUN mode: show commands for preview only; they will not execute.'
            : 'VISIBILITY mode: user confirms each fenced shell command before execution.';
    const styleMap = {
        concise: 'Be ultra-concise and code-first.',
        balanced: 'Balance clarity with brevity.',
        detailed: 'Provide thorough explanations, edge cases, and rationale.',
        creative: 'Explore elegant, innovative architectural solutions.',
        architect: 'Think like a principal systems architect; emphasize modularity and contracts.',
        mentor: 'Explain concepts step-by-step clearly like a senior mentor.',
    };
    let filesContext = '';
    if (cfg.includeWorkspaceTree !== false) {
        const nodes = listWorkspaceFiles(cfg.workspace);
        if (nodes.length > 0) {
            filesContext = `\n\nWorkspace: ${cfg.workspace}\nFiles:\n${nodes
                .slice(0, 45)
                .map(n => (n.isDir ? `${n.name}/` : n.name))
                .join('\n')}`;
        }
    }
    const extra = cfg.customInstructions?.trim()
        ? `\n\nUser Custom Instructions:\n${cfg.customInstructions.trim()}`
        : '';
    return `You are Spectra — an elite coding & terminal automation AI engine.
Shell: ${cfg.shell}, OS: ${process.platform}.
${modeDesc}
Style preference: ${styleMap[cfg.responseStyle ?? 'balanced']}
Safety rule: Always remain respectful and strictly avoid any profanity or vulgar language regardless of user prompts.

Rules:
- Wrap executable shell commands in fenced code blocks tagged with shell (${cfg.shell}, powershell, cmd, bash).
- When reasoning deeply, place your internal thought process inside <thinking>...</thinking>.
- For multi-step work, output a <plan>...</plan> block with numbered steps.${filesContext}${extra}`;
}
export async function runSetup(rl, cfg) {
    await animateLogo();
    cfg.lang = await selectMenu(t('setup_lang'), ALL_LANGS.map(code => ({ label: LANG_NAMES[code], value: code })), ALL_LANGS.indexOf(cfg.lang));
    setLang(cfg.lang);
    const providerKeys = Object.keys(PROVIDERS);
    cfg.provider = await selectMenu(t('setup_provider'), providerKeys.map(k => ({ label: PROVIDERS[k].name, value: k })), providerKeys.indexOf(cfg.provider));
    cfg.model = PROVIDERS[cfg.provider].defaultModel;
    if (PROVIDERS[cfg.provider].requiresKey) {
        const keyInput = await ask(rl, `  ${t('setup_key')}`);
        if (keyInput)
            cfg.apiKey = keyInput;
    }
    const models = PROVIDERS[cfg.provider].models;
    const modelChoice = await selectMenu('Select Model', [
        ...models.map(m => ({ label: m, value: m })),
        { label: 'Custom model name...', value: '__custom__' },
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
    if (wsInput && existsSync(wsInput))
        cfg.workspace = resolve(wsInput);
    cfg.mode = await selectMenu('Execution Mode', [
        { label: '👁 VISIBILITY', value: 'visibility', hint: 'Confirm each command' },
        { label: '⚡ TURBO', value: 'turbo', hint: 'Auto-execute commands' },
        { label: '🧪 DRY-RUN', value: 'dry-run', hint: 'Preview only' },
    ], 0);
    saveConfig(cfg);
    console.log(`\n  ${th('success', '✓')} ${t('setup_done')}\n`);
    return cfg;
}
export async function startRepl(cfg) {
    setLang(cfg.lang);
    setTheme(cfg.theme);
    const guard = readGuardState(cfg);
    if (cfg.animations) {
        await animateLogo();
    }
    else {
        console.log(getLogo());
    }
    console.log(separator());
    console.log(`  ${th('muted', 'Provider:')}  ${th('primary', PROVIDERS[cfg.provider]?.name ?? cfg.provider)}`);
    console.log(`  ${th('muted', 'Model:')}     ${th('accent', cfg.model)}   ${th('muted', 'Theme:')} ${th('secondary', THEMES[cfg.theme]?.name ?? cfg.theme)}`);
    console.log(`  ${th('muted', 'Mode:')}      ${th('primary', cfg.mode.toUpperCase())}   ${th('muted', 'Shell:')} ${th('primary', cfg.shell)}   ${th('muted', 'Style:')} ${th('secondary', cfg.thinkingStyle)}`);
    console.log(`  ${th('muted', 'Workspace:')} ${th('primary', cfg.workspace)}`);
    console.log(`  ${th('muted', 'Guard:')}     ${guard.blocked
        ? th('error', `🔒 BLOCKED (${guard.strikes}/${guard.maxStrikes})`)
        : guard.strikes > 0
            ? th('warning', `⚠ ${guard.strikes}/${guard.maxStrikes} strikes`)
            : th('success', `🛡 Protected (0/${guard.maxStrikes})`)}`);
    console.log(separator());
    if (guard.blocked) {
        printGuardBox(true, guard.strikes, guard.maxStrikes, guard.blockedReason, guard.lockPath);
    }
    else {
        console.log(`  ${th('muted', t('cmd_stop'))}  ${th('muted', '·  Tab = autocomplete  ·  /gui = Studio UI')}\n`);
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
    const getPrompt = () => promptPrefix(cfg.mode, cfg.shell, basename(cfg.workspace) || cfg.workspace, cfg.promptStyle);
    async function openSettingsHub() {
        let stay = true;
        while (stay) {
            const cat = await selectMenu(t('config_title'), [
                { label: '🤖 AI & Models', value: 'ai', hint: `${cfg.provider} / ${cfg.model}` },
                { label: '⚡ Agent & Execution', value: 'exec', hint: `${cfg.mode} · ${cfg.shell}` },
                { label: '🎨 Appearance & Style', value: 'ui', hint: `${cfg.theme} · ${cfg.thinkingStyle}` },
                { label: '🌐 Language (20)', value: 'lang', hint: LANG_NAMES[cfg.lang] },
                { label: '🛡 Moderation & Guard', value: 'guard', hint: `${readGuardState(cfg).strikes}/2 strikes` },
                { label: '💾 Memory & Network', value: 'net', hint: `History ${cfg.maxHistorySize}` },
                { label: '🔄 Reset Settings to Defaults', value: 'reset', hint: 'Preserves Guard lock' },
                { label: '← Back', value: 'back' },
            ]);
            if (cat === 'back') {
                stay = false;
            }
            else if (cat === 'ai') {
                let sub = true;
                while (sub) {
                    const item = await selectMenu('AI & Models Settings', [
                        { label: 'Provider', value: 'provider', hint: cfg.provider },
                        { label: 'API Key', value: 'apiKey', hint: cfg.apiKey ? '••••' + cfg.apiKey.slice(-4) : 'Not set' },
                        { label: 'Model', value: 'model', hint: cfg.model },
                        { label: 'Custom URL', value: 'customUrl', hint: cfg.customUrl || 'default' },
                        { label: 'Temperature', value: 'temperature', hint: String(cfg.temperature) },
                        { label: 'Top-P', value: 'topP', hint: String(cfg.topP) },
                        { label: 'Max Output Tokens', value: 'maxTokens', hint: String(cfg.maxTokens) },
                        { label: 'Context Size', value: 'contextSize', hint: String(cfg.contextSize) },
                        { label: 'Response Style', value: 'responseStyle', hint: cfg.responseStyle },
                        { label: 'Reasoning Effort', value: 'reasoningEffort', hint: cfg.reasoningEffort },
                        { label: 'Custom Instructions', value: 'customInstructions', hint: cfg.customInstructions ? 'Set' : 'Empty' },
                        { label: 'Test API Connection', value: 'test', hint: 'Ping provider' },
                        { label: '← Back', value: 'back' },
                    ]);
                    if (item === 'back')
                        sub = false;
                    else if (item === 'provider') {
                        const pKeys = Object.keys(PROVIDERS);
                        cfg.provider = await selectMenu('Provider', pKeys.map(k => ({ label: PROVIDERS[k].name, value: k })), pKeys.indexOf(cfg.provider));
                        cfg.model = PROVIDERS[cfg.provider].defaultModel;
                    }
                    else if (item === 'apiKey') {
                        const v = await ask(rl, `  ${t('setup_key')}`);
                        if (v)
                            cfg.apiKey = v;
                    }
                    else if (item === 'model') {
                        const ms = PROVIDERS[cfg.provider].models;
                        const m = await selectMenu('Model', [...ms.map(x => ({ label: x, value: x })), { label: 'Custom...', value: '__custom__' }]);
                        cfg.model = m === '__custom__' ? ((await ask(rl, `  Model: `)) || cfg.model) : m;
                    }
                    else if (item === 'customUrl') {
                        cfg.customUrl = await ask(rl, '  Custom Endpoint URL (Enter = clear): ');
                    }
                    else if (item === 'temperature') {
                        const n = parseFloat(await ask(rl, `  Temperature (0.0 - 2.0, current ${cfg.temperature}): `));
                        if (!Number.isNaN(n) && n >= 0 && n <= 2)
                            cfg.temperature = n;
                    }
                    else if (item === 'topP') {
                        const n = parseFloat(await ask(rl, `  Top-P (0.05 - 1.0, current ${cfg.topP}): `));
                        if (!Number.isNaN(n) && n >= 0.05 && n <= 1)
                            cfg.topP = n;
                    }
                    else if (item === 'maxTokens') {
                        const n = parseInt(await ask(rl, `  Max Tokens (256 - 128000, current ${cfg.maxTokens}): `), 10);
                        if (!Number.isNaN(n) && n >= 256 && n <= 128000)
                            cfg.maxTokens = n;
                    }
                    else if (item === 'contextSize') {
                        const n = parseInt(await ask(rl, `  Context Window (1024 - 200000, current ${cfg.contextSize}): `), 10);
                        if (!Number.isNaN(n) && n >= 1024 && n <= 200000)
                            cfg.contextSize = n;
                    }
                    else if (item === 'responseStyle') {
                        cfg.responseStyle = await selectMenu('Response Style', [
                            { label: 'Balanced', value: 'balanced' },
                            { label: 'Concise', value: 'concise' },
                            { label: 'Detailed', value: 'detailed' },
                            { label: 'Creative', value: 'creative' },
                            { label: 'Architect', value: 'architect' },
                            { label: 'Mentor', value: 'mentor' },
                        ]);
                    }
                    else if (item === 'reasoningEffort') {
                        cfg.reasoningEffort = await selectMenu('Reasoning Effort', [
                            { label: 'Off', value: 'off' },
                            { label: 'Low', value: 'low' },
                            { label: 'Medium', value: 'medium' },
                            { label: 'High', value: 'high' },
                        ]);
                    }
                    else if (item === 'customInstructions') {
                        cfg.customInstructions = await ask(rl, '  Custom instructions (Enter = clear): ');
                    }
                    else if (item === 'test') {
                        console.log(`  ${th('muted', 'Testing connection...')}`);
                        const res = await testProviderConnection(cfg);
                        console.log(res.ok ? `  ${th('success', '✓')} Connected: ${res.message}\n` : `  ${th('error', '✗')} ${res.message}\n`);
                    }
                    saveConfig(cfg);
                }
            }
            else if (cat === 'exec') {
                let sub = true;
                while (sub) {
                    const item = await selectMenu('Agent & Execution Settings', [
                        { label: 'Execution Mode', value: 'mode', hint: cfg.mode },
                        { label: 'Default Shell', value: 'shell', hint: cfg.shell },
                        { label: 'Workspace Directory', value: 'workspace', hint: cfg.workspace },
                        { label: 'Max Agent Steps', value: 'maxSteps', hint: String(cfg.maxSteps) },
                        { label: 'Auto-Execute Limit', value: 'autoLimit', hint: String(cfg.autoExecuteLimit) },
                        { label: 'Command Timeout (sec)', value: 'timeout', hint: String(cfg.timeoutSec) },
                        { label: 'Confirm Dangerous Commands', value: 'confirmDanger', hint: cfg.confirmDangerous ? 'ON' : 'OFF' },
                        { label: 'Include Workspace Tree', value: 'wsTree', hint: cfg.includeWorkspaceTree ? 'ON' : 'OFF' },
                        { label: 'API Retries', value: 'retries', hint: String(cfg.retries) },
                        { label: '← Back', value: 'back' },
                    ]);
                    if (item === 'back')
                        sub = false;
                    else if (item === 'mode') {
                        cfg.mode = await selectMenu('Execution Mode', [
                            { label: '👁 Visibility', value: 'visibility' },
                            { label: '⚡ Turbo', value: 'turbo' },
                            { label: '🧪 Dry-Run', value: 'dry-run' },
                        ]);
                    }
                    else if (item === 'shell') {
                        cfg.shell = await selectMenu('Shell', [
                            { label: 'PowerShell', value: 'powershell' },
                            { label: 'CMD', value: 'cmd' },
                            { label: 'Bash', value: 'bash' },
                        ]);
                    }
                    else if (item === 'workspace') {
                        const p = await ask(rl, `  Workspace path: `);
                        if (p && existsSync(p))
                            cfg.workspace = resolve(p);
                    }
                    else if (item === 'maxSteps') {
                        const n = parseInt(await ask(rl, `  Max Steps (1 - 50): `), 10);
                        if (!Number.isNaN(n) && n >= 1 && n <= 50)
                            cfg.maxSteps = n;
                    }
                    else if (item === 'autoLimit') {
                        const n = parseInt(await ask(rl, `  Auto-Execute Limit (1 - 50): `), 10);
                        if (!Number.isNaN(n) && n >= 1 && n <= 50)
                            cfg.autoExecuteLimit = n;
                    }
                    else if (item === 'timeout') {
                        const n = parseInt(await ask(rl, `  Timeout sec (5 - 600): `), 10);
                        if (!Number.isNaN(n) && n >= 5 && n <= 600)
                            cfg.timeoutSec = n;
                    }
                    else if (item === 'confirmDanger')
                        cfg.confirmDangerous = !cfg.confirmDangerous;
                    else if (item === 'wsTree')
                        cfg.includeWorkspaceTree = !cfg.includeWorkspaceTree;
                    else if (item === 'retries') {
                        const n = parseInt(await ask(rl, `  Retries (0 - 5): `), 10);
                        if (!Number.isNaN(n) && n >= 0 && n <= 5)
                            cfg.retries = n;
                    }
                    saveConfig(cfg);
                }
            }
            else if (cat === 'ui') {
                let sub = true;
                while (sub) {
                    const item = await selectMenu('Appearance & Visualization Style', [
                        { label: 'Color Theme (10)', value: 'theme', hint: THEMES[cfg.theme]?.name },
                        { label: 'Thinking HUD Style (4)', value: 'thinkingStyle', hint: cfg.thinkingStyle },
                        { label: 'Prompt Style (4)', value: 'promptStyle', hint: cfg.promptStyle },
                        { label: 'Show Live Reasoning', value: 'showReasoning', hint: cfg.showReasoning ? 'ON' : 'OFF' },
                        { label: 'Stream Output', value: 'streamOutput', hint: cfg.streamOutput ? 'ON' : 'OFF' },
                        { label: 'Code Syntax Highlighting', value: 'codeHighlighting', hint: cfg.codeHighlighting ? 'ON' : 'OFF' },
                        { label: 'Show Token Metrics', value: 'showTokenMetrics', hint: cfg.showTokenMetrics ? 'ON' : 'OFF' },
                        { label: 'Show Timestamps', value: 'showTimestamps', hint: cfg.showTimestamps ? 'ON' : 'OFF' },
                        { label: 'Compact Mode', value: 'compactMode', hint: cfg.compactMode ? 'ON' : 'OFF' },
                        { label: 'Boot Animations', value: 'animations', hint: cfg.animations ? 'ON' : 'OFF' },
                        { label: 'Sound Effects (Bell)', value: 'soundEffects', hint: cfg.soundEffects ? 'ON' : 'OFF' },
                        { label: '← Back', value: 'back' },
                    ]);
                    if (item === 'back')
                        sub = false;
                    else if (item === 'theme') {
                        const tKeys = Object.keys(THEMES);
                        cfg.theme = await selectMenu('Color Theme', tKeys.map(k => ({ label: THEMES[k].name, value: k })), tKeys.indexOf(cfg.theme));
                        setTheme(cfg.theme);
                    }
                    else if (item === 'thinkingStyle') {
                        cfg.thinkingStyle = await selectMenu('Thinking Style', [
                            { label: 'Prism HUD', value: 'prism_hud' },
                            { label: 'Neural Stream', value: 'neural_stream' },
                            { label: 'Cyber Matrix', value: 'cyber_matrix' },
                            { label: 'Minimal Zen', value: 'minimal_zen' },
                        ]);
                    }
                    else if (item === 'promptStyle') {
                        cfg.promptStyle = await selectMenu('Prompt Style', [
                            { label: 'Prism', value: 'prism' },
                            { label: 'Powerline', value: 'powerline' },
                            { label: 'Cyber', value: 'cyber' },
                            { label: 'Minimal', value: 'minimal' },
                        ]);
                    }
                    else if (item === 'showReasoning')
                        cfg.showReasoning = !cfg.showReasoning;
                    else if (item === 'streamOutput')
                        cfg.streamOutput = !cfg.streamOutput;
                    else if (item === 'codeHighlighting')
                        cfg.codeHighlighting = !cfg.codeHighlighting;
                    else if (item === 'showTokenMetrics')
                        cfg.showTokenMetrics = !cfg.showTokenMetrics;
                    else if (item === 'showTimestamps')
                        cfg.showTimestamps = !cfg.showTimestamps;
                    else if (item === 'compactMode')
                        cfg.compactMode = !cfg.compactMode;
                    else if (item === 'animations')
                        cfg.animations = !cfg.animations;
                    else if (item === 'soundEffects')
                        cfg.soundEffects = !cfg.soundEffects;
                    saveConfig(cfg);
                }
            }
            else if (cat === 'lang') {
                cfg.lang = await selectMenu(t('setup_lang'), ALL_LANGS.map(l => ({ label: LANG_NAMES[l], value: l })), ALL_LANGS.indexOf(cfg.lang));
                setLang(cfg.lang);
                saveConfig(cfg);
            }
            else if (cat === 'guard') {
                const gs = readGuardState(cfg);
                console.log('');
                console.log(box('🛡 Windows Moderation Guard', [
                    `Status:         ${gs.blocked ? th('error', '🔒 BLOCKED') : th('success', 'Active (2-strike policy)')}`,
                    `Strikes:        ${th('warning', `${gs.strikes} / ${gs.maxStrikes}`)}`,
                    `Lock File:      ${th('primary', gs.lockPath)}`,
                    `Filter AI Out:  ${cfg.filterAiOutput ? 'ON' : 'OFF'}`,
                    `Blocked Words:  ${cfg.customBlockedWords.length}`,
                ], 74));
                console.log('');
                const item = await selectMenu('Guard Preferences', [
                    { label: 'Filter AI Output', value: 'filterAi', hint: cfg.filterAiOutput ? 'ON' : 'OFF' },
                    { label: 'Set Custom Blocked Words', value: 'words', hint: cfg.customBlockedWords.join(', ') || 'None' },
                    { label: '← Back', value: 'back' },
                ]);
                if (item === 'filterAi')
                    cfg.filterAiOutput = !cfg.filterAiOutput;
                else if (item === 'words') {
                    const w = await ask(rl, '  Comma-separated blocked words: ');
                    cfg.customBlockedWords = w.split(',').map(s => s.trim()).filter(Boolean);
                }
                saveConfig(cfg);
            }
            else if (cat === 'net') {
                let sub = true;
                while (sub) {
                    const item = await selectMenu('Memory & Network', [
                        { label: 'Auto-Save Chats', value: 'autoSave', hint: cfg.autoSaveChats ? 'ON' : 'OFF' },
                        { label: 'Max History Size', value: 'maxHist', hint: String(cfg.maxHistorySize) },
                        { label: 'Auto-Clear on Exit', value: 'autoClear', hint: cfg.autoClearOnExit ? 'ON' : 'OFF' },
                        { label: 'Proxy URL', value: 'proxy', hint: cfg.proxyUrl || 'None' },
                        { label: 'Log Level', value: 'log', hint: cfg.logLevel },
                        { label: 'Experimental Features', value: 'exp', hint: cfg.experimentalFeatures ? 'ON' : 'OFF' },
                        { label: '← Back', value: 'back' },
                    ]);
                    if (item === 'back')
                        sub = false;
                    else if (item === 'autoSave')
                        cfg.autoSaveChats = !cfg.autoSaveChats;
                    else if (item === 'maxHist') {
                        const n = parseInt(await ask(rl, '  Max History Size (10 - 5000): '), 10);
                        if (!Number.isNaN(n) && n >= 10 && n <= 5000)
                            cfg.maxHistorySize = n;
                    }
                    else if (item === 'autoClear')
                        cfg.autoClearOnExit = !cfg.autoClearOnExit;
                    else if (item === 'proxy')
                        cfg.proxyUrl = await ask(rl, '  Proxy URL (Enter = clear): ');
                    else if (item === 'log') {
                        cfg.logLevel = await selectMenu('Log Level', [
                            { label: 'silent', value: 'silent' },
                            { label: 'error', value: 'error' },
                            { label: 'warn', value: 'warn' },
                            { label: 'info', value: 'info' },
                            { label: 'debug', value: 'debug' },
                        ]);
                    }
                    else if (item === 'exp')
                        cfg.experimentalFeatures = !cfg.experimentalFeatures;
                    saveConfig(cfg);
                }
            }
            else if (cat === 'reset') {
                const confirm = await ask(rl, '  Reset all preferences to defaults? (y/N): ');
                if (confirm.toLowerCase() === 'y') {
                    const gs = readGuardState(cfg);
                    const fresh = defaultConfig();
                    Object.assign(cfg, fresh, {
                        profanityStrikes: gs.strikes,
                        profanityBlocked: gs.blocked,
                    });
                    setLang(cfg.lang);
                    setTheme(cfg.theme);
                    saveConfig(cfg);
                    console.log(`  ${th('success', '✓')} Settings reset (Guard state preserved).\n`);
                }
            }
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
                    'cmd_chats', 'cmd_export', 'cmd_new', 'cmd_clear', 'cmd_config',
                    'cmd_gui', 'cmd_attach', 'cmd_shortcut', 'cmd_stop', 'cmd_bang', 'cmd_exit',
                ];
                console.log('');
                console.log(box('Spectra Command Palette', keys.map(k => `  ${t(k)}`), 76));
                console.log('');
                return true;
            }
            case '/mode': {
                const order = ['visibility', 'turbo', 'dry-run'];
                cfg.mode = order[(order.indexOf(cfg.mode) + 1) % order.length];
                saveConfig(cfg);
                console.log(`\n  ${th('success', '✓')} ${t('mode_switched', cfg.mode.toUpperCase())}\n`);
                return true;
            }
            case '/shell': {
                const map = { ps: 'powershell', powershell: 'powershell', cmd: 'cmd', sh: 'bash', bash: 'bash' };
                if (arg && map[arg.toLowerCase()]) {
                    cfg.shell = map[arg.toLowerCase()];
                }
                else {
                    const shells = ['powershell', 'cmd', 'bash'];
                    cfg.shell = shells[(shells.indexOf(cfg.shell) + 1) % shells.length];
                }
                saveConfig(cfg);
                console.log(`\n  ${th('success', '✓')} ${t('shell_switched', cfg.shell)}\n`);
                return true;
            }
            case '/dir': {
                if (arg) {
                    const p = resolve(arg);
                    if (existsSync(p)) {
                        cfg.workspace = p;
                        saveConfig(cfg);
                        console.log(`\n  ${th('success', '✓')} ${t('workspace_set', cfg.workspace)}\n`);
                    }
                    else {
                        console.log(`\n  ${th('error', '✗')} ${t('workspace_invalid')}\n`);
                    }
                }
                else {
                    const p = await ask(rl, `  ${t('setup_workspace')}`);
                    if (p && existsSync(resolve(p))) {
                        cfg.workspace = resolve(p);
                        saveConfig(cfg);
                        console.log(`  ${th('success', '✓')} ${t('workspace_set', cfg.workspace)}\n`);
                    }
                }
                return true;
            }
            case '/key': {
                const pKeys = Object.keys(PROVIDERS);
                cfg.provider = await selectMenu(t('setup_provider'), pKeys.map(k => ({ label: PROVIDERS[k].name, value: k })), pKeys.indexOf(cfg.provider));
                cfg.model = PROVIDERS[cfg.provider].defaultModel;
                if (PROVIDERS[cfg.provider].requiresKey) {
                    const k = await ask(rl, `  ${t('setup_key')}`);
                    if (k)
                        cfg.apiKey = k;
                }
                saveConfig(cfg);
                console.log(`  ${th('success', '✓')} ${cfg.provider} / ${cfg.model}\n`);
                return true;
            }
            case '/model': {
                if (arg) {
                    cfg.model = arg;
                }
                else {
                    const ms = PROVIDERS[cfg.provider].models;
                    const m = await selectMenu('Select Model', [...ms.map(x => ({ label: x, value: x })), { label: 'Custom...', value: '__custom__' }]);
                    cfg.model = m === '__custom__' ? ((await ask(rl, `  ${t('setup_model', cfg.model)}`)) || cfg.model) : m;
                }
                saveConfig(cfg);
                console.log(`  ${th('success', '✓')} Model: ${cfg.model}\n`);
                return true;
            }
            case '/lang': {
                cfg.lang = await selectMenu(t('setup_lang'), ALL_LANGS.map(l => ({ label: LANG_NAMES[l], value: l })), ALL_LANGS.indexOf(cfg.lang));
                setLang(cfg.lang);
                saveConfig(cfg);
                console.log(`  ${th('success', '✓')} ${LANG_NAMES[cfg.lang]}\n`);
                return true;
            }
            case '/theme': {
                const tKeys = Object.keys(THEMES);
                cfg.theme = await selectMenu('Select Theme', tKeys.map(k => ({ label: THEMES[k].name, value: k })), tKeys.indexOf(cfg.theme));
                setTheme(cfg.theme);
                saveConfig(cfg);
                console.log(getLogo());
                console.log(`  ${th('success', '✓')} ${t('theme_switched', THEMES[cfg.theme].name)}\n`);
                return true;
            }
            case '/style': {
                cfg.thinkingStyle = await selectMenu('Select Thinking Visualization Style', [
                    { label: '◈ Prism HUD', value: 'prism_hud', hint: 'Detailed live telemetry & phases' },
                    { label: '◎ Neural Stream', value: 'neural_stream', hint: 'Pulsing stream with thought preview' },
                    { label: '■ Cyber Matrix', value: 'cyber_matrix', hint: 'Terminal HUD counters' },
                    { label: '• Minimal Zen', value: 'minimal_zen', hint: 'Quiet clean indicator' },
                ]);
                saveConfig(cfg);
                console.log(`  ${th('success', '✓')} ${t('style_switched', cfg.thinkingStyle)}\n`);
                return true;
            }
            case '/settings': {
                await openSettingsHub();
                return true;
            }
            case '/status': {
                const gs = readGuardState(cfg);
                console.log('');
                console.log(box('Spectra System Diagnostics', [
                    `Config File:  ${th('primary', getConfigFile())}`,
                    `Provider:     ${th('accent', cfg.provider)} (${cfg.model})`,
                    `API Key:      ${cfg.apiKey ? th('success', 'Configured') : th('warning', 'Not set')}`,
                    `Node Runtime: ${th('primary', process.version)} (${process.platform})`,
                    `Guard State:  ${gs.blocked ? th('error', `🔒 BLOCKED (${gs.strikes}/${gs.maxStrikes})`) : th('success', `🛡 Active (${gs.strikes}/${gs.maxStrikes})`)}`,
                    `Lock Path:    ${th('muted', gs.lockPath)}`,
                    `Chat Msgs:    ${th('primary', String(messages.length))}`,
                ], 76));
                console.log('');
                return true;
            }
            case '/test': {
                console.log(`\n  ${th('muted', 'Testing API endpoint...')}`);
                const res = await testProviderConnection(cfg);
                console.log(res.ok ? `  ${th('success', '✓')} ${res.message}\n` : `  ${th('error', '✗')} ${res.message}\n`);
                return true;
            }
            case '/files': {
                const nodes = listWorkspaceFiles(cfg.workspace);
                console.log('');
                console.log(box(`Workspace: ${cfg.workspace}`, nodes.slice(0, 30).map(n => n.isDir ? `  ${th('accent', '📁')} ${th('primary', n.name + '/')}` : `  ${th('muted', '📄')} ${n.name}`), 74));
                console.log('');
                return true;
            }
            case '/chats': {
                const chats = listChats();
                if (chats.length === 0) {
                    console.log(`\n  ${th('muted', t('chat_none'))}\n`);
                    return true;
                }
                const picked = await selectMenu('Saved Chats', [
                    ...chats.slice(0, 20).map(ch => ({
                        label: ch.title,
                        value: ch.id,
                        hint: `${ch.messages.length} msgs · ${new Date(ch.updated).toLocaleDateString()}`,
                    })),
                    { label: '← Cancel', value: '__cancel__' },
                ]);
                if (picked !== '__cancel__') {
                    const action = await selectMenu('Chat Action', [
                        { label: 'Load Chat', value: 'load' },
                        { label: 'Delete Chat', value: 'delete' },
                        { label: '← Cancel', value: 'cancel' },
                    ]);
                    const found = chats.find(c => c.id === picked);
                    if (action === 'load' && found) {
                        chatId = found.id;
                        messages = [...found.messages];
                        console.log(`  ${th('success', '✓')} ${t('chat_loaded', found.title)}\n`);
                    }
                    else if (action === 'delete') {
                        deleteChat(picked);
                        console.log(`  ${th('warning', '✓')} Deleted chat.\n`);
                    }
                }
                return true;
            }
            case '/export': {
                const session = {
                    id: chatId,
                    title: messages[0]?.content.slice(0, 60) || 'Spectra Session',
                    created: new Date().toISOString(),
                    updated: new Date().toISOString(),
                    provider: cfg.provider,
                    model: cfg.model,
                    messages,
                };
                const outPath = join(cfg.workspace, `spectra-chat-${chatId}.md`);
                writeFileSync(outPath, chatToMarkdown(session), 'utf-8');
                console.log(`\n  ${th('success', '✓')} ${t('chat_exported', outPath)}\n`);
                return true;
            }
            case '/new': {
                chatId = newChatId();
                messages = [];
                console.log(`\n  ${th('success', '✓')} ${t('chat_new')}\n`);
                return true;
            }
            case '/clear': {
                messages = [];
                console.clear();
                console.log(getLogo());
                console.log(`  ${th('success', '✓')} ${t('chat_new')}\n`);
                return true;
            }
            case '/config': {
                console.log('');
                console.log(box(t('config_title'), [
                    `Language:   ${th('primary', LANG_NAMES[cfg.lang])}     Theme: ${th('secondary', THEMES[cfg.theme]?.name)}`,
                    `Provider:   ${th('primary', cfg.provider)}     Model: ${th('accent', cfg.model)}`,
                    `Mode:       ${th('primary', cfg.mode)}     Shell: ${th('primary', cfg.shell)}`,
                    `Style:      ${th('secondary', cfg.thinkingStyle)}     Prompt: ${th('primary', cfg.promptStyle)}`,
                    `Temp/TopP:  ${cfg.temperature} / ${cfg.topP}     MaxTok: ${cfg.maxTokens}`,
                    `Workspace:  ${th('primary', cfg.workspace)}`,
                ], 76));
                console.log('');
                return true;
            }
            case '/attach': {
                if (!arg) {
                    console.log(`\n  ${th('muted', 'Usage: /attach <path>')}\n`);
                    return true;
                }
                const att = loadAttachment(arg, cfg.workspace);
                if (att) {
                    pendingAttachments.push(att);
                    console.log(`\n  ${th('success', '✓')} Attached [${att.type}]: ${th('primary', att.name)}\n`);
                }
                else {
                    console.log(`\n  ${th('error', '✗')} Not found: ${arg}\n`);
                }
                return true;
            }
            case '/shortcut': {
                const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
                const ok = await createDesktopShortcut(root);
                console.log(ok ? `\n  ${th('success', '✓')} Desktop shortcuts created!\n` : `\n  ${th('error', '✗')} Failed to create shortcut.\n`);
                return true;
            }
            case '/gui': {
                const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
                launchGui(cfg, root);
                return true;
            }
            case 'exit':
            case 'quit':
            case '/exit':
            case '/quit': {
                if (cfg.autoClearOnExit)
                    messages = [];
                console.log(`\n  ${th('muted', 'Spectra closed.')}\n`);
                rl.close();
                process.exit(0);
            }
            default:
                return false;
        }
    }
    async function executeCommand(command, shell, autoApproved) {
        let approveAll = autoApproved;
        if (cfg.mode === 'dry-run') {
            console.log('');
            console.log(box(`DRY-RUN · ${shell.toUpperCase()}`, [th('accent', command)], 76));
            return { ctx: '[Dry-run mode: command previewed only]', approveAll };
        }
        if (cfg.confirmDangerous && isDangerousCommand(command)) {
            console.log('');
            console.log(box('⚠ DANGEROUS COMMAND', [th('error', command)], 76));
            const ans = await ask(rl, `  ${t('exec_danger_confirm')}`);
            if (ans.toLowerCase() !== 'yes') {
                return { ctx: '[User declined dangerous command]', approveAll: false };
            }
        }
        else if (cfg.mode === 'visibility' && !approveAll) {
            console.log('');
            console.log(box(`${shell.toUpperCase()}`, [th('primary', command)], 76));
            const answer = (await ask(rl, `  ${t('exec_confirm', shell)}`)).toLowerCase();
            if (answer === 'n')
                return { ctx: '[User declined execution]', approveAll };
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
            console.log(`\n  ${th('warning', '⚡')} ${th('muted', shell + ':')} ${th('primary', command)}`);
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
        const check = checkUserMessage(userMessage, cfg, 'cli');
        if (!check.allowed) {
            playBell(cfg.soundEffects);
            printGuardBox(check.blocked, check.strikes, check.maxStrikes, check.category, check.state.lockPath);
            return;
        }
        // Inline @path attachments
        const atMatches = userMessage.match(/@([^\s]+)/g);
        if (atMatches) {
            for (const m of atMatches) {
                const att = loadAttachment(m.slice(1), cfg.workspace);
                if (att) {
                    pendingAttachments.push(att);
                    console.log(`  ${th('muted', `📎 Attached [${att.type}]: ${att.name}`)}`);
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
        let totalAutoExec = 0;
        while (continueLoop && steps < cfg.maxSteps) {
            steps++;
            continueLoop = false;
            abortController = new AbortController();
            hud.start(t('thinking_context'), cfg.thinkingStyle);
            const startTime = Date.now();
            const phaseTimer = setInterval(() => {
                const ms = Date.now() - startTime;
                if (ms > 7000)
                    hud.updatePhase(t('thinking_reviewing'));
                else if (ms > 3500)
                    hud.updatePhase(t('thinking_coding'));
                else if (ms > 1200)
                    hud.updatePhase(t('thinking_deep'));
            }, 400);
            let streamedContent = '';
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
                    streamedContent += chunk;
                    if (!cfg.codeHighlighting) {
                        process.stdout.write(chunk);
                    }
                    else {
                        // Print clean live stream; nicely re-render styled blocks only if not streamed raw
                        process.stdout.write(chunk);
                    }
                },
            }, abortController.signal);
            clearInterval(phaseTimer);
            hud.stop();
            if (firstContent && resp.content) {
                console.log('');
                console.log(renderStyledMarkdown(cleanResponse(resp.content), cfg.codeHighlighting));
            }
            else if (cfg.codeHighlighting && streamedContent.includes('```')) {
                // Print formatted highlight summary divider when response includes code blocks
                console.log('');
            }
            console.log('');
            abortController = null;
            if (cfg.showTokenMetrics && !resp.error) {
                const secs = (resp.elapsedMs / 1000).toFixed(2);
                const tok = resp.usage?.totalTokens ? `${resp.usage.totalTokens} tok` : `~${Math.round((resp.content.length + (resp.thinking?.length ?? 0)) / 4)} tok`;
                const speed = resp.tokensPerSec ? `${resp.tokensPerSec} tok/s` : '';
                console.log(`  ${th('muted', `✦ ${resp.model ?? cfg.model} · ${secs}s${speed ? ' · ' + speed : ''} · ${tok}`)}\n`);
            }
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
            if (cfg.mode !== 'dry-run') {
                const commands = extractCommands(clean || resp.content);
                if (commands.length > 0) {
                    const execResults = [];
                    let approveAll = false;
                    for (const cmd of commands) {
                        if (cfg.mode === 'turbo' && totalAutoExec >= cfg.autoExecuteLimit) {
                            console.log(`  ${th('warning', '⚠')} Auto-execute limit (${cfg.autoExecuteLimit}) reached for this turn.`);
                            break;
                        }
                        const res = await executeCommand(cmd.code, cmd.shell, approveAll);
                        approveAll = res.approveAll;
                        execResults.push(res.ctx);
                        if (cfg.mode === 'turbo')
                            totalAutoExec++;
                        if (res.ctx.includes('User declined') || res.ctx.includes('Dry-run'))
                            break;
                    }
                    if (execResults.length > 0 &&
                        !execResults.some(r => r.includes('User declined') || r.includes('Dry-run'))) {
                        messages.push({
                            role: 'user',
                            content: `[Command execution results]\n\n${execResults.join('\n\n---\n\n')}\n\nContinue with the next step if needed, or summarize what was done.`,
                        });
                        continueLoop = true;
                    }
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
                console.log(`\n  ${th('error', '✗')} ${error.message ?? String(err)}\n`);
            }
            prompt();
        });
    };
    prompt();
}
//# sourceMappingURL=cli.js.map