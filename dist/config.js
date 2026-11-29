import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { readEncryptedFile, writeEncryptedFile } from './vault.js';
const CONFIG_DIR = join(homedir(), '.spectra');
const CONFIG_DB_FILE = join(CONFIG_DIR, 'config.db');
const LEGACY_CONFIG_JSON = join(CONFIG_DIR, 'config.json');
const CHATS_DIR = join(CONFIG_DIR, 'chats');
export function getConfigDir() {
    return CONFIG_DIR;
}
export function getChatsDir() {
    return CHATS_DIR;
}
export function getConfigFile() {
    return CONFIG_DB_FILE;
}
export const PROVIDERS = {
    openrouter: {
        name: 'OpenRouter',
        url: 'https://openrouter.ai/api/v1/chat/completions',
        defaultModel: 'deepseek/deepseek-chat',
        requiresKey: true,
        models: [
            'deepseek/deepseek-chat',
            'deepseek/deepseek-r1',
            'google/gemini-2.5-flash',
            'google/gemini-2.5-pro',
            'anthropic/claude-sonnet-4',
            'openai/gpt-4o',
            'qwen/qwen-2.5-coder-32b-instruct',
        ],
    },
    deepseek: {
        name: 'DeepSeek',
        url: 'https://api.deepseek.com/chat/completions',
        defaultModel: 'deepseek-chat',
        requiresKey: true,
        models: ['deepseek-chat', 'deepseek-reasoner', 'deepseek-coder'],
    },
    openai: {
        name: 'OpenAI',
        url: 'https://api.openai.com/v1/chat/completions',
        defaultModel: 'gpt-4o',
        requiresKey: true,
        models: ['gpt-4o', 'gpt-4.1', 'gpt-4.1-mini', 'o3-mini'],
    },
    claude: {
        name: 'Anthropic',
        url: 'https://api.anthropic.com/v1/messages',
        defaultModel: 'claude-sonnet-4-20250514',
        requiresKey: true,
        models: ['claude-sonnet-4-20250514', 'claude-3-7-sonnet-20250219', 'claude-3-5-haiku-20241022'],
    },
    gemini: {
        name: 'Google Gemini',
        url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
        defaultModel: 'gemini-2.5-flash',
        requiresKey: true,
        models: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
    },
    groq: {
        name: 'Groq',
        url: 'https://api.groq.com/openai/v1/chat/completions',
        defaultModel: 'llama-3.3-70b-versatile',
        requiresKey: true,
        models: ['llama-3.3-70b-versatile', 'deepseek-r1-distill-llama-70b'],
    },
    nararouter: {
        name: 'NaraRouter',
        url: 'https://api.nararouter.com/v1/chat/completions',
        defaultModel: 'deepseek-chat',
        requiresKey: true,
        models: ['deepseek-chat', 'gpt-4o', 'claude-3-7-sonnet'],
    },
    yandexgpt: {
        name: 'Yandex Cloud',
        url: 'https://llm.api.cloud.yandex.net/v1/chat/completions',
        defaultModel: 'gpt://<folder_id>/yandexgpt/latest',
        requiresKey: true,
        models: ['gpt://<folder_id>/yandexgpt/latest', 'gpt://<folder_id>/yandexgpt-lite/latest'],
    },
    custom: {
        name: 'Custom Endpoint',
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
    'nordic_frost',
    'tokyo_night',
    'monokai_pro',
    'sakura_dark',
]);
const VALID_LANGS = new Set(['en', 'ru', 'uk', 'es', 'de', 'fr', 'zh', 'ja', 'ko', 'ar']);
export function defaultConfig() {
    return {
        lang: 'en',
        provider: 'openrouter',
        apiKey: '',
        model: 'deepseek/deepseek-chat',
        customUrl: '',
        mode: 'visibility',
        shell: process.platform === 'win32' ? 'powershell' : 'bash',
        workspace: process.cwd(),
        theme: 'solar_obsidian',
        thinkingStyle: 'hud',
        compactMode: false,
        showTimestamps: true,
        codeHighlighting: true,
        soundEffects: false,
        temperature: 0.7,
        maxTokens: 4096,
        contextSize: 32000,
        responseStyle: 'balanced',
        showReasoning: true,
        streamOutput: true,
        customInstructions: '',
        maxSteps: 10,
        timeoutSec: 120,
        confirmDangerous: true,
        includeWorkspaceTree: true,
        guardEnabled: true,
        maxProfanityStrikes: 2,
        filterOutput: true,
        customBlockedWords: [],
        profanityStrikes: 0,
        profanityBlocked: false,
        autoSaveChats: true,
        maxHistorySize: 100,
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
    if (!['visibility', 'turbo'].includes(cfg.mode))
        cfg.mode = 'visibility';
    if (!['powershell', 'cmd', 'bash'].includes(cfg.shell)) {
        cfg.shell = process.platform === 'win32' ? 'powershell' : 'bash';
    }
    if (!['hud', 'stream', 'minimal'].includes(cfg.thinkingStyle))
        cfg.thinkingStyle = 'hud';
    if (!['concise', 'balanced', 'detailed'].includes(cfg.responseStyle))
        cfg.responseStyle = 'balanced';
    cfg.temperature = Math.min(2, Math.max(0, Number(cfg.temperature) || 0.7));
    cfg.maxTokens = Math.min(128000, Math.max(256, Math.round(Number(cfg.maxTokens) || 4096)));
    cfg.contextSize = Math.min(200000, Math.max(1024, Math.round(Number(cfg.contextSize) || 32000)));
    cfg.maxSteps = Math.min(50, Math.max(1, Math.round(Number(cfg.maxSteps) || 10)));
    cfg.timeoutSec = Math.min(600, Math.max(5, Math.round(Number(cfg.timeoutSec) || 120)));
    cfg.maxHistorySize = Math.min(2000, Math.max(10, Math.round(Number(cfg.maxHistorySize) || 100)));
    cfg.maxProfanityStrikes = 2;
    if (!Array.isArray(cfg.customBlockedWords))
        cfg.customBlockedWords = [];
    return cfg;
}
export function loadConfig() {
    const res = readEncryptedFile(CONFIG_DB_FILE);
    if (res.ok && res.data) {
        return sanitizeConfig(res.data);
    }
    if (res.tampered) {
        // Reject tampered config database and reset to safe defaults
        return defaultConfig();
    }
    // Migrate legacy plain-text config.json into encrypted config.db once
    if (existsSync(LEGACY_CONFIG_JSON)) {
        try {
            const json = JSON.parse(readFileSync(LEGACY_CONFIG_JSON, 'utf-8'));
            const migrated = sanitizeConfig(json);
            saveConfig(migrated);
            rmSync(LEGACY_CONFIG_JSON, { force: true });
            return migrated;
        }
        catch {
            return defaultConfig();
        }
    }
    return defaultConfig();
}
export function saveConfig(cfg) {
    const clean = sanitizeConfig(cfg);
    writeEncryptedFile(CONFIG_DB_FILE, clean);
    if (existsSync(LEGACY_CONFIG_JSON)) {
        try {
            rmSync(LEGACY_CONFIG_JSON, { force: true });
        }
        catch { /* ignore */ }
    }
}
//# sourceMappingURL=config.js.map