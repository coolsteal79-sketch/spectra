export type LangCode = 'en' | 'ru' | 'uk' | 'es' | 'de' | 'fr' | 'zh' | 'ja' | 'ko' | 'ar';

export type ProviderName =
  | 'openrouter'
  | 'deepseek'
  | 'nararouter'
  | 'yandexgpt'
  | 'groq'
  | 'openai'
  | 'claude'
  | 'gemini'
  | 'custom';

export type ExecMode = 'visibility' | 'turbo';
export type ShellType = 'powershell' | 'cmd' | 'bash';

export type ThemeName =
  | 'solar_obsidian'
  | 'crimson_eclipse'
  | 'aurora_emerald'
  | 'velvet_indigo'
  | 'nordic_frost'
  | 'tokyo_night'
  | 'monokai_pro'
  | 'sakura_dark';

export type ThinkingStyle = 'hud' | 'stream' | 'minimal';
export type ResponseStyle = 'concise' | 'balanced' | 'detailed';

export interface ProviderDef {
  name: string;
  url: string;
  defaultModel: string;
  models: string[];
  requiresKey: boolean;
}

export interface SpectraConfig {
  lang: LangCode;
  provider: ProviderName;
  apiKey: string;
  apiKeyUpdatedAt?: string;
  model: string;
  customUrl: string;
  mode: ExecMode;
  shell: ShellType;
  workspace: string;

  theme: ThemeName;
  thinkingStyle: ThinkingStyle;
  compactMode: boolean;
  showTimestamps: boolean;
  codeHighlighting: boolean;
  soundEffects: boolean;

  temperature: number;
  maxTokens: number;
  contextSize: number;
  responseStyle: ResponseStyle;
  showReasoning: boolean;
  streamOutput: boolean;
  customInstructions: string;

  maxSteps: number;
  timeoutSec: number;
  confirmDangerous: boolean;
  includeWorkspaceTree: boolean;

  guardEnabled: boolean;
  maxProfanityStrikes: number;
  filterOutput: boolean;
  customBlockedWords: string[];
  profanityStrikes: number;
  profanityBlocked: boolean;

  autoSaveChats: boolean;
  maxHistorySize: number;
}

export interface SpectraSession {
  uid: string;
  email: string;
  idToken: string;
  refreshToken: string;
  expiresAt: number;
  linked: boolean;
  linkedAt: string;
  blocked?: boolean;
  blockReason?: string;
  adminMessage?: string;
  giftedApiKey?: string;
  giftedProvider?: ProviderName;
  giftedModel?: string;
  apiKeyRevokedAt?: string;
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

export interface ApiUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface ModelSwitchEvent {
  time: string;
  from: string;
  to: string;
  provider: ProviderName;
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
