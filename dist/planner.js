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
    return { thinking, plan };
}
export function displayReasoning(reasoning) {
    if (reasoning.thinking) {
        const allLines = reasoning.thinking.split('\n');
        const lines = allLines.slice(0, 12).map(l => th('muted', l.length > 74 ? l.slice(0, 71) + '...' : l));
        if (allLines.length > 12)
            lines.push(th('muted', `... (+${allLines.length - 12} lines)`));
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
        commands.push({ shell, code, lang, dangerous: isDangerousCommand(code) });
    }
    return commands;
}
export function cleanResponse(text) {
    return text
        .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
        .replace(/<plan>[\s\S]*?<\/plan>/gi, '')
        .trim();
}
export class ThinkingStreamSplitter {
    buffer = '';
    mode = 'content';
    push(chunk, onThinking, onContent) {
        this.buffer += chunk;
        while (this.buffer.length > 0) {
            if (this.mode === 'content') {
                const tIdx = this.buffer.search(/<thinking>/i);
                const pIdx = this.buffer.search(/<plan>/i);
                let openIdx = -1;
                let nextMode = 'thinking';
                let openLen = 10;
                if (tIdx !== -1 && (pIdx === -1 || tIdx < pIdx)) {
                    openIdx = tIdx;
                    nextMode = 'thinking';
                    openLen = '<thinking>'.length;
                }
                else if (pIdx !== -1) {
                    openIdx = pIdx;
                    nextMode = 'plan';
                    openLen = '<plan>'.length;
                }
                if (openIdx === -1) {
                    const lt = this.buffer.lastIndexOf('<');
                    const tail = lt !== -1 ? this.buffer.slice(lt).toLowerCase() : '';
                    if (lt !== -1 && ('<thinking>'.startsWith(tail) || '<plan>'.startsWith(tail))) {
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
                if (openIdx > 0)
                    onContent?.(this.buffer.slice(0, openIdx));
                this.buffer = this.buffer.slice(openIdx + openLen);
                this.mode = nextMode;
            }
            else {
                const closeTag = this.mode === 'thinking' ? '</thinking>' : '</plan>';
                const closeRe = this.mode === 'thinking' ? /<\/thinking>/i : /<\/plan>/i;
                const closeIdx = this.buffer.search(closeRe);
                if (closeIdx === -1) {
                    const lt = this.buffer.lastIndexOf('<');
                    if (lt !== -1 && closeTag.startsWith(this.buffer.slice(lt).toLowerCase())) {
                        const safe = this.buffer.slice(0, lt);
                        if (safe && this.mode === 'thinking')
                            onThinking?.(safe);
                        this.buffer = this.buffer.slice(lt);
                    }
                    else {
                        if (this.mode === 'thinking')
                            onThinking?.(this.buffer);
                        this.buffer = '';
                    }
                    break;
                }
                if (closeIdx > 0 && this.mode === 'thinking')
                    onThinking?.(this.buffer.slice(0, closeIdx));
                this.buffer = this.buffer.slice(closeIdx + closeTag.length);
                this.mode = 'content';
            }
        }
    }
    flush(onThinking, onContent) {
        if (!this.buffer)
            return;
        if (this.mode === 'thinking')
            onThinking?.(this.buffer);
        else if (this.mode === 'content')
            onContent?.(this.buffer);
        this.buffer = '';
    }
}
//# sourceMappingURL=planner.js.map