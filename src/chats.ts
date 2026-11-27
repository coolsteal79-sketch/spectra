// ─── Spectra — Chat Session Persistence ───────────────────────────────────────
import {
  readFileSync,
  writeFileSync,
  readdirSync,
  mkdirSync,
  existsSync,
  rmSync,
} from 'node:fs';
import { join } from 'node:path';
import { getChatsDir } from './config.js';
import type { ChatMessage, ChatSession, ProviderName } from './types.js';

export function saveChat(
  id: string,
  messages: ChatMessage[],
  provider: ProviderName,
  model: string,
  maxHistorySize = 100
): void {
  const dir = getChatsDir();
  mkdirSync(dir, { recursive: true });
  const nonSystem = messages.filter(m => m.role !== 'system').slice(-maxHistorySize);
  if (nonSystem.length === 0) return;

  const firstContent = nonSystem[0].content.replace(/[\r\n]+/g, ' ').trim();
  const title = firstContent.length > 60 ? `${firstContent.slice(0, 60)}...` : (firstContent || 'Untitled Chat');

  const existing = loadChat(id);
  const session: ChatSession = {
    id,
    title: existing?.title && existing.title !== 'Untitled Chat' ? existing.title : title,
    created: existing?.created ?? new Date().toISOString(),
    updated: new Date().toISOString(),
    provider,
    model,
    messages: nonSystem,
  };

  writeFileSync(join(dir, `${id}.json`), JSON.stringify(session, null, 2), 'utf-8');
}

export function loadChat(id: string): ChatSession | null {
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '');
  const filePath = join(getChatsDir(), `${safeId}.json`);
  if (!existsSync(filePath)) return null;
  try {
    return JSON.parse(readFileSync(filePath, 'utf-8')) as ChatSession;
  } catch {
    return null;
  }
}

export function deleteChat(id: string): boolean {
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '');
  const filePath = join(getChatsDir(), `${safeId}.json`);
  if (!existsSync(filePath)) return false;
  rmSync(filePath, { force: true });
  return true;
}

export function listChats(): ChatSession[] {
  const dir = getChatsDir();
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter(f => f.endsWith('.json'))
    .map(f => {
      try {
        return JSON.parse(readFileSync(join(dir, f), 'utf-8')) as ChatSession;
      } catch {
        return null;
      }
    })
    .filter((s): s is ChatSession => s !== null)
    .sort((a, b) => new Date(b.updated).getTime() - new Date(a.updated).getTime());
}

export function chatToMarkdown(session: ChatSession): string {
  const lines: string[] = [
    `# ${session.title}`,
    '',
    `- **Provider:** ${session.provider}`,
    `- **Model:** ${session.model}`,
    `- **Updated:** ${session.updated}`,
    '',
    '---',
    '',
  ];
  for (const m of session.messages) {
    const label = m.role === 'user' ? 'User' : 'Spectra AI';
    lines.push(`## ${label}${m.timestamp ? ` (${m.timestamp})` : ''}`, '');
    if (m.thinking) {
      lines.push('<details><summary>Thinking</summary>', '', m.thinking, '', '</details>', '');
    }
    lines.push(m.content, '', '---', '');
  }
  return lines.join('\n');
}

export function newChatId(): string {
  const now = new Date();
  return now.toISOString().replace(/[-:T.Z]/g, '').slice(0, 15) + '_' + Math.random().toString(36).slice(2, 6);
}
