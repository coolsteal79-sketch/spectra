// ─── Spectra — Plan, Reasoning & Command Extractor + Stream Tag Splitter ───────
import { box, th } from './ui.js';
import { t } from './i18n.js';
import { isDangerousCommand } from './executor.js';
export function extractReasoning(text, externalThinking = '') {
    let thinking = externalThinking.trim();
    const plan = [];
    const thinkingMatches = Array.from(text.matchAll(/<thinking>([\s\S]*?)<\/thinking>/gi));
    if (thinkingMatches.length > 0) {
        const inlineThinking = thinkingMatches.map(m => m[1].trim()).filter(Boolean).join('\n\n');
        thinking = thinking ? `${thinking}\n\n${inlineThinking}` : inlineThinking;
    }
    const planMatch = text.match(/<plan>([\s\S]*?)<\/plan>/i);
    if (planMatch) {
        const planText = planMatch[1].trim();
        const stepRegex = /^\s*(\d+)[\.)]\s+(.+)/gm;
        let m;
        while ((m = stepRegex.exec(planText)) !== null) {
            plan.push({ index: parseInt(m[1], 10), text: m[2].trim(), status: 'pending' });
        }
    }
    if (plan.length === 0) {
        const lines = text.split('\n');
        let inList = false;
        for (const line of lines) {
            const stepMatch = line.match(/^\s*(\d+)\.\s+\*\*(.+?)\*\*/);
            if (stepMatch) {
                plan.push({ index: parseInt(stepMatch[1], 10), text: stepMatch[2].trim(), status: 'pending' });
                inList = true;
            }
            else if (inList && !line.trim()) {
                break;
            }
        }
    }
    return { thinking, plan };
}
export function displayReasoning(reasoning) {
    if (reasoning.thinking) {
        const allLines = reasoning.thinking.split('\n');
        const lines = allLines.slice(0, 14).map(l => th('muted', l.length > 74 ? l.slice(0, 71) + '...' : l));
        if (allLines.length > 14) {
            lines.push(th('muted', `... (+${allLines.length - 14} lines)`));
        }
        console.log(box(t('reasoning_title'), lines, 80));
        console.log('');
    }
    if (reasoning.plan.length > 0) {
        const planLines = reasoning.plan.map((step) => {
            const icon = step.status === 'done' ? th('success', '✓')
                : step.status === 'running' ? th('warning', '▸')
                    : step.status === 'failed' ? th('error', '✗')
                        : th('muted', '○');
            return `${icon} ${th('primary', String(step.index))}. ${step.text}`;
        });
        console.log(box(t('plan_title'), planLines, 80));
        console.log('');
    }
}
export function extractCommands(text) {
    const commands = [];
    const pattern = /```(powershell|pwsh|ps1|cmd|bat|bash|sh|shell|zsh|fish)\s*\n([\s\S]*?)```/gi;
    let match;
    while ((match = pattern.exec(text)) !== null) {
        const lang = (match[1] ?? '').toLowerCase();
        const code = match[2].trim();
        if (!code)
            continue;
        let shell;
        if (lang === 'cmd' || lang === 'bat')
            shell = 'cmd';
        else if (['bash', 'sh', 'shell', 'zsh', 'fish'].includes(lang))
            shell = 'bash';
        else
            shell = 'powershell';
        commands.push({
            shell,
            code,
            lang,
            dangerous: isDangerousCommand(code),
        });
    }
    return commands;
}
export function cleanResponse(text) {
    return text
        .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
        .replace(/<plan>[\s\S]*?<\/plan>/gi, '')
        .trim();
}
/**
 * Splits incoming streamed content so <thinking>...</thinking> blocks are routed
 * live to the thinking stream while normal tokens go to content.
 */
export class ThinkingStreamSplitter {
    buffer = '';
    inThinking = false;
    push(chunk, onThinking, onContent) {
        this.buffer += chunk;
        while (this.buffer.length > 0) {
            if (!this.inThinking) {
                const openIdx = this.buffer.search(/<thinking>/i);
                if (openIdx === -1) {
                    // Keep trailing partial "<thinking" prefix safely buffered
                    const lt = this.buffer.lastIndexOf('<');
                    if (lt !== -1 && '<thinking>'.startsWith(this.buffer.slice(lt).toLowerCase())) {
                        const safe = this.buffer.slice(0, lt);
                        if (safe)
                            onContent?.(safe);
                        this.buffer = this.buffer.slice(lt);
                    }
                    else {
                        onContent?.(this.buffer);
                        this.buffer = '';
                    }
                    break;
                }
                if (openIdx > 0) {
                    onContent?.(this.buffer.slice(0, openIdx));
                }
                this.buffer = this.buffer.slice(openIdx + '<thinking>'.length);
                this.inThinking = true;
            }
            else {
                const closeIdx = this.buffer.search(/<\/thinking>/i);
                if (closeIdx === -1) {
                    const lt = this.buffer.lastIndexOf('<');
                    if (lt !== -1 && '</thinking>'.startsWith(this.buffer.slice(lt).toLowerCase())) {
                        const safe = this.buffer.slice(0, lt);
                        if (safe)
                            onThinking?.(safe);
                        this.buffer = this.buffer.slice(lt);
                    }
                    else {
                        onThinking?.(this.buffer);
                        this.buffer = '';
                    }
                    break;
                }
                if (closeIdx > 0) {
                    onThinking?.(this.buffer.slice(0, closeIdx));
                }
                this.buffer = this.buffer.slice(closeIdx + '</thinking>'.length);
                this.inThinking = false;
            }
        }
    }
    flush(onThinking, onContent) {
        if (!this.buffer)
            return;
        if (this.inThinking)
            onThinking?.(this.buffer);
        else
            onContent?.(this.buffer);
        this.buffer = '';
    }
}
//# sourceMappingURL=planner.js.map