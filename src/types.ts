export type LangCode =
  | 'en' | 'ru' | 'uk' | 'es' | 'de'
  | 'fr' | 'it' | 'pt' | 'pl' | 'zh'
  | 'ja' | 'ko' | 'ar' | 'hi' | 'tr'
  | 'nl' | 'cs' | 'vi' | 'id' | 'sv';

export type ProviderName =
  | 'openrouter'
  | 'deepseek'
  | 'nararouter'
  | 'yandexgpt'
  | 'groq'
  | 'openai'
  | 'claude'
  | 'gemini'
  | 'ollama'
  | 'custom';

export type ExecMode = 'visibility' | 'turbo' | 'dry-run';
export type ShellType = 'powershell' | 'cmd' | 'bash';

export type ThemeName =
  | 'solar_obsidian'
  | 'crimson_eclipse'
  | 'aurora_emerald'
  | 'velvet_indigo'
  | 'cyber_amber'
  | 'nordic_frost'
  | 'tokyo_night'
  | 'monokai_pro'
  | 'sakura_dark'
  | 'matrix_phosphor';

export type ThinkingStyle = 'prism_hud' | 'neural_stream' | 'cyber_matrix' | 'minimal_zen';
export type ResponseStyle = 'concise' | 'balanced' | 'detailed' | 'creative' | 'architect' | 'mentor';
export type PromptStyle = 'prism' | 'minimal' | 'powerline' | 'cyber';
export type ReasoningEffort = 'off' | 'low' | 'medium' | 'high';
export type LogLevel = 'silent' | 'error' | 'warn' | 'info' | 'debug';

export interface ProviderDef {
  name: string;
  url: string;
  defaultModel: string;
  models: string[];
  requiresKey: boolean;
}

export interface SpectraConfig {
  // Core
  lang: LangCode;
  provider: ProviderName;
  apiKey: string;
  model: string;
  customUrl: string;
  mode: ExecMode;
  shell: ShellType;
  workspace: string;

  // Appearance & Style
  theme: ThemeName;
  thinkingStyle: ThinkingStyle;
  promptStyle: PromptStyle;
  fontSize: number;
  compactMode: boolean;
  showTimestamps: boolean;
  showTokenMetrics: boolean;
  codeHighlighting: boolean;
  animations: boolean;
  soundEffects: boolean;
  showWelcome: boolean;

  // AI & Model Tuning
  temperature: number;
  topP: number;
  maxTokens: number;
  contextSize: number;
  responseStyle: ResponseStyle;
  reasoningEffort: ReasoningEffort;
  showReasoning: boolean;
  streamOutput: boolean;
  customInstructions: string;

  // Agent & Execution
  maxSteps: number;
  autoExecuteLimit: number;
  timeoutSec: number;
  confirmDangerous: boolean;
  includeWorkspaceTree: boolean;
  retries: number;

  // Moderation & Guard
  guardEnabled: boolean;
  maxProfanityStrikes: number;
  filterAiOutput: boolean;
  customBlockedWords: string[];
  profanityStrikes: number;
  profanityBlocked: boolean;

  // Memory & Network
  autoSaveChats: boolean;
  maxHistorySize: number;
  autoClearOnExit: boolean;
  proxyUrl: string;
  logLevel: LogLevel;
  experimentalFeatures: boolean;
}

export interface Attachment {
  type: 'image' | 'video' | 'file' | 'folder';
  path: string;
  name: string;
  mimeType?: string;
  dataBase64?: string;
  textContent?: string;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
  thinking?: string;
  timestamp?: string;
  attachments?: Attachment[];
}

export interface ChatSession {
  id: string;
  title: string;
  created: string;
  updated: string;
  provider: ProviderName;
  model: string;
  messages: ChatMessage[];
}

export interface ExtractedCommand {
  shell: ShellType;
  code: string;
  lang: string;
  dangerous?: boolean;
}

export interface ExecResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  killed: boolean;
  durationMs: number;
}

export interface PlanStep {
  index: number;
  text: string;
  status: 'pending' | 'running' | 'done' | 'failed';
}

export interface ReasoningBlock {
  thinking: string;
  plan: PlanStep[];
}

export interface ModelSwitchEvent {
  time: string;
  from: string;
  to: string;
  provider: ProviderName;
}

export interface ApiUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface ApiResponse {
  content: string;
  thinking?: string;
  model?: string;
  usage?: ApiUsage;
  elapsedMs: number;
  tokensPerSec?: number;
  error?: boolean;
}

export interface StreamCallbacks {
  onThinking?: (chunk: string) => void;
  onContent?: (chunk: string) => void;
  onModel?: (model: string) => void;
}

export type ViolationCategory = 'profanity' | 'abuse' | 'coercion' | 'custom_word';

export interface GuardViolation {
  timestamp: string;
  category: ViolationCategory;
  source: 'cli' | 'gui';
  excerpt: string;
}

export interface GuardState {
  version: number;
  strikes: number;
  maxStrikes: number;
  blocked: boolean;
  blockedAt?: string;
  blockedReason?: string;
  violations: GuardViolation[];
  updatedAt: string;
  lockPath: string;
  signature: string;
}

export interface GuardCheckResult {
  allowed: boolean;
  blocked: boolean;
  strikes: number;
  maxStrikes: number;
  category?: ViolationCategory;
  reason?: string;
  state: GuardState;
}
