// ─── Spectra — Configuration Manager ───────────────────────────────────────────
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
const CONFIG_DIR = join(homedir(), '.spectra');
const CONFIG_FILE = join(CONFIG_DIR, 'config.json');
const CHATS_DIR = join(CONFIG_DIR, 'chats');
const LEGACY_CONFIG_FILES = [
    join(homedir(), '.codepulse', 'config.json'),
    join(homedir(), '.bytecode', 'config.json'),
];
export function getConfigDir() {
    return CONFIG_DIR;
}
export function getChatsDir() {
    return CHATS_DIR;
}
export function getConfigFile() {
    return CONFIG_FILE;
}
export const PROVIDERS = {
    openrouter: {
        name: 'OpenRouter (All-in-One: Gemini, Claude, GPT, DeepSeek, Grok)',
        url: 'https://openrouter.ai/api/v1/chat/completions',
        defaultModel: 'deepseek/deepseek-chat',
        requiresKey: true,
        models: [
            'deepseek/deepseek-chat',
            'deepseek/deepseek-r1',
            'google/gemini-2.5-flash',
            'google/gemini-2.5-pro',
            'anthropic/claude-sonnet-4',
            'anthropic/claude-3.7-sonnet',
            'openai/gpt-4o',
            'openai/o3-mini',
            'x-ai/grok-3',
            'meta-llama/llama-4-maverick',
            'qwen/qwen-2.5-coder-32b-instruct',
            'mistralai/mistral-large-2411',
        ],
    },
    deepseek: {
        name: 'DeepSeek API (V3, R1)',
        url: 'https://api.deepseek.com/chat/completions',
        defaultModel: 'deepseek-chat',
        requiresKey: true,
        models: ['deepseek-chat', 'deepseek-reasoner', 'deepseek-coder'],
    },
    openai: {
        name: 'OpenAI (GPT-4o / o3 / GPT-4.1)',
        url: 'https://api.openai.com/v1/chat/completions',
        defaultModel: 'gpt-4o',
        requiresKey: true,
        models: ['gpt-4o', 'gpt-4.1', 'gpt-4.1-mini', 'o3-mini', 'gpt-4o-mini'],
    },
    claude: {
        name: 'Anthropic Claude (Sonnet 4 / 3.7 / Haiku)',
        url: 'https://api.anthropic.com/v1/messages',
        defaultModel: 'claude-sonnet-4-20250514',
        requiresKey: true,
        models: [
            'claude-sonnet-4-20250514',
            'claude-3-7-sonnet-20250219',
            'claude-3-5-haiku-20241022',
        ],
    },
    gemini: {
        name: 'Google Gemini (2.5 Pro / 2.5 Flash)',
        url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
        defaultModel: 'gemini-2.5-flash',
        requiresKey: true,
        models: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
    },
    groq: {
        name: 'Groq (Ultra-Fast Inference)',
        url: 'https://api.groq.com/openai/v1/chat/completions',
        defaultModel: 'llama-3.3-70b-versatile',
        requiresKey: true,
        models: [
            'llama-3.3-70b-versatile',
            'deepseek-r1-distill-llama-70b',
            'qwen-qwq-32b',
        ],
    },
    nararouter: {
        name: 'NaraRouter (Fast Model Router)',
        url: 'https://api.nararouter.com/v1/chat/completions',
        defaultModel: 'deepseek-chat',
        requiresKey: true,
        models: ['deepseek-chat', 'gpt-4o', 'claude-3-7-sonnet', 'gemini-2.5-flash'],
    },
    yandexgpt: {
        name: 'YandexGPT (Yandex Cloud AI)',
        url: 'https://llm.api.cloud.yandex.net/v1/chat/completions',
        defaultModel: 'gpt://<folder_id>/yandexgpt/latest',
        requiresKey: true,
        models: [
            'gpt://<folder_id>/yandexgpt/latest',
            'gpt://<folder_id>/yandexgpt-lite/latest',
            'gpt://<folder_id>/llama/latest',
        ],
    },
    ollama: {
        name: 'Ollama (Local PC Models)',
        url: 'http://localhost:11434/v1/chat/completions',
        defaultModel: 'deepseek-r1',
        requiresKey: false,
        models: ['deepseek-r1', 'qwen2.5-coder', 'llama3.2', 'codellama', 'gemma3'],
    },
    custom: {
        name: 'Custom OpenAI-Compatible (LM Studio, vLLM, LocalAI)',
        url: 'http://localhost:8000/v1/chat/completions',
        defaultModel: 'default',
        requiresKey: false,
        models: ['default'],
    },
};
const VALID_THEMES = new Set([
    'solar_obsidian',
    'crimson_eclipse',
    'aurora_emerald',
    'velvet_indigo',
    'cyber_amber',
    'nordic_frost',
    'tokyo_night',
    'monokai_pro',
    'sakura_dark',
    'matrix_phosphor',
]);
const VALID_LANGS = new Set([
    'en', 'ru', 'uk', 'es', 'de', 'fr', 'it', 'pt', 'pl', 'zh',
    'ja', 'ko', 'ar', 'hi', 'tr', 'nl', 'cs', 'vi', 'id', 'sv',
]);
export function defaultConfig() {
    return {
        lang: 'ru',
        provider: 'openrouter',
        apiKey: '',
        model: 'deepseek/deepseek-chat',
        customUrl: '',
        mode: 'visibility',
        shell: process.platform === 'win32' ? 'powershell' : 'bash',
        workspace: process.cwd(),
        theme: 'solar_obsidian',
        thinkingStyle: 'prism_hud',
        promptStyle: 'prism',
        fontSize: 14,
        compactMode: false,
        showTimestamps: true,
        showTokenMetrics: true,
        codeHighlighting: true,
        animations: true,
        soundEffects: false,
        showWelcome: true,
        temperature: 0.7,
        topP: 0.95,
        maxTokens: 4096,
        contextSize: 32000,
        responseStyle: 'balanced',
        reasoningEffort: 'medium',
        showReasoning: true,
        streamOutput: true,
        customInstructions: '',
        maxSteps: 10,
        autoExecuteLimit: 5,
        timeoutSec: 120,
        confirmDangerous: true,
        includeWorkspaceTree: true,
        retries: 2,
        guardEnabled: true,
        maxProfanityStrikes: 2,
        filterAiOutput: true,
        customBlockedWords: [],
        profanityStrikes: 0,
        profanityBlocked: false,
        autoSaveChats: true,
        maxHistorySize: 100,
        autoClearOnExit: false,
        proxyUrl: '',
        logLevel: 'info',
        experimentalFeatures: false,
    };
}
export function sanitizeConfig(raw) {
    const cfg = defaultConfig();
    Object.assign(cfg, raw);
    if (!VALID_LANGS.has(cfg.lang))
        cfg.lang = 'en';
    if (!PROVIDERS[cfg.provider])
        cfg.provider = 'openrouter';
    if (!VALID_THEMES.has(cfg.theme))
        cfg.theme = 'solar_obsidian';
    if (!['visibility', 'turbo', 'dry-run'].includes(cfg.mode))
        cfg.mode = 'visibility';
    if (!['powershell', 'cmd', 'bash'].includes(cfg.shell)) {
        cfg.shell = process.platform === 'win32' ? 'powershell' : 'bash';
    }
    if (!['prism_hud', 'neural_stream', 'cyber_matrix', 'minimal_zen'].includes(cfg.thinkingStyle)) {
        cfg.thinkingStyle = 'prism_hud';
    }
    if (!['prism', 'minimal', 'powerline', 'cyber'].includes(cfg.promptStyle)) {
        cfg.promptStyle = 'prism';
    }
    if (!['concise', 'balanced', 'detailed', 'creative', 'architect', 'mentor'].includes(cfg.responseStyle)) {
        cfg.responseStyle = 'balanced';
    }
    if (!['off', 'low', 'medium', 'high'].includes(cfg.reasoningEffort)) {
        cfg.reasoningEffort = 'medium';
    }
    cfg.temperature = Math.min(2, Math.max(0, Number(cfg.temperature) || 0.7));
    cfg.topP = Math.min(1, Math.max(0.05, Number(cfg.topP) || 0.95));
    cfg.maxTokens = Math.min(128000, Math.max(256, Math.round(Number(cfg.maxTokens) || 4096)));
    cfg.contextSize = Math.min(200000, Math.max(1024, Math.round(Number(cfg.contextSize) || 32000)));
    cfg.fontSize = Math.min(20, Math.max(11, Math.round(Number(cfg.fontSize) || 14)));
    cfg.maxSteps = Math.min(50, Math.max(1, Math.round(Number(cfg.maxSteps) || 10)));
    cfg.autoExecuteLimit = Math.min(50, Math.max(1, Math.round(Number(cfg.autoExecuteLimit) || 5)));
    cfg.timeoutSec = Math.min(600, Math.max(5, Math.round(Number(cfg.timeoutSec) || 120)));
    cfg.retries = Math.min(5, Math.max(0, Math.round(Number(cfg.retries) || 2)));
    cfg.maxHistorySize = Math.min(5000, Math.max(10, Math.round(Number(cfg.maxHistorySize) || 100)));
    cfg.maxProfanityStrikes = 2;
    if (!Array.isArray(cfg.customBlockedWords))
        cfg.customBlockedWords = [];
    return cfg;
}
export function loadConfig() {
    if (existsSync(CONFIG_FILE)) {
        try {
            const json = JSON.parse(readFileSync(CONFIG_FILE, 'utf-8'));
            return sanitizeConfig(json);
        }
        catch {
            return defaultConfig();
        }
    }
    // Migrate core preferences from legacy ~/.codepulse or ~/.bytecode if present
    for (const legacyFile of LEGACY_CONFIG_FILES) {
        if (existsSync(legacyFile)) {
            try {
                const legacy = JSON.parse(readFileSync(legacyFile, 'utf-8'));
                const migrated = sanitizeConfig({
                    ...legacy,
                    theme: 'solar_obsidian', // Apply new signature Spectra theme on upgrade
                });
                saveConfig(migrated);
                return migrated;
            }
            catch {
                /* ignore corrupt legacy config */
            }
        }
    }
    return defaultConfig();
}
export function saveConfig(cfg) {
    mkdirSync(CONFIG_DIR, { recursive: true });
    const clean = sanitizeConfig(cfg);
    writeFileSync(CONFIG_FILE, JSON.stringify(clean, null, 2), 'utf-8');
}
//# sourceMappingURL=config.js.map