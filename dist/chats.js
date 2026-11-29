import { readdirSync, existsSync, rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getChatsDir } from './config.js';
import { readEncryptedFile, writeEncryptedFile } from './vault.js';
export function saveChat(id, messages, provider, model, maxHistorySize = 100) {
    const dir = getChatsDir();
    const nonSystem = messages.filter(m => m.role !== 'system').slice(-maxHistorySize);
    if (nonSystem.length === 0)
        return;
    const firstContent = nonSystem[0].content.replace(/[\r\n]+/g, ' ').trim();
    const title = firstContent.length > 60 ? `${firstContent.slice(0, 60)}...` : (firstContent || 'Untitled');
    const existing = loadChat(id);
    const session = {
        id,
        title: existing?.title && existing.title !== 'Untitled' ? existing.title : title,
        created: existing?.created ?? new Date().toISOString(),
        updated: new Date().toISOString(),
        provider,
        model,
        messages: nonSystem,
    };
    writeEncryptedFile(join(dir, `${id}.sdat`), session);
    const legacyPath = join(dir, `${id}.json`);
    if (existsSync(legacyPath)) {
        try {
            rmSync(legacyPath, { force: true });
        }
        catch { /* ignore */ }
    }
}
export function loadChat(id) {
    const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '');
    const encPath = join(getChatsDir(), `${safeId}.sdat`);
    const encRes = readEncryptedFile(encPath);
    if (encRes.ok && encRes.data)
        return encRes.data;
    if (!encRes.missing && encRes.tampered)
        return null;
    // Migrate legacy unencrypted JSON chat to encrypted .sdat and delete plaintext
    const legacyPath = join(getChatsDir(), `${safeId}.json`);
    if (existsSync(legacyPath)) {
        try {
            const parsed = JSON.parse(readFileSync(legacyPath, 'utf-8'));
            writeEncryptedFile(encPath, parsed);
            rmSync(legacyPath, { force: true });
            return parsed;
        }
        catch {
            return null;
        }
    }
    return null;
}
export function deleteChat(id) {
    const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '');
    let deleted = false;
    for (const ext of ['.sdat', '.json']) {
        const filePath = join(getChatsDir(), `${safeId}${ext}`);
        if (existsSync(filePath)) {
            rmSync(filePath, { force: true });
            deleted = true;
        }
    }
    return deleted;
}
export function listChats() {
    const dir = getChatsDir();
    if (!existsSync(dir))
        return [];
    const byId = new Map();
    for (const f of readdirSync(dir)) {
        if (f.endsWith('.sdat')) {
            const id = f.slice(0, -5);
            const s = loadChat(id);
            if (s)
                byId.set(s.id, s);
        }
        else if (f.endsWith('.json')) {
            const id = f.slice(0, -5);
            if (!byId.has(id)) {
                const s = loadChat(id);
                if (s)
                    byId.set(s.id, s);
            }
        }
    }
    return Array.from(byId.values()).sort((a, b) => new Date(b.updated).getTime() - new Date(a.updated).getTime());
}
export function chatToMarkdown(session) {
    const lines = [
        `# ${session.title}`,
        '',
        `- Provider: ${session.provider}`,
        `- Model: ${session.model}`,
        `- Updated: ${session.updated}`,
        '',
        '---',
        '',
    ];
    for (const m of session.messages) {
        const label = m.role === 'user' ? 'User' : 'Spectra';
        lines.push(`## ${label}${m.timestamp ? ` (${m.timestamp})` : ''}`, '');
        if (m.thinking) {
            lines.push('<details><summary>Log</summary>', '', m.thinking, '', '</details>', '');
        }
        lines.push(m.content, '', '---', '');
    }
    return lines.join('\n');
}
export function newChatId() {
    const now = new Date();
    return now.toISOString().replace(/[-:T.Z]/g, '').slice(0, 15) + '_' + Math.random().toString(36).slice(2, 6);
}
//# sourceMappingURL=chats.js.map