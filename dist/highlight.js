// ─── Spectra — ANSI Code Syntax Highlighter & Markdown Terminal Formatter ─────
import { c, th } from './ui.js';
const KEYWORDS = new Set([
    'import', 'export', 'from', 'default', 'const', 'let', 'var', 'function', 'async', 'await',
    'return', 'if', 'else', 'for', 'while', 'switch', 'case', 'break', 'continue', 'try', 'catch',
    'finally', 'throw', 'new', 'class', 'extends', 'implements', 'interface', 'type', 'enum',
    'public', 'private', 'protected', 'readonly', 'true', 'false', 'null', 'undefined', 'void',
    'def', 'elif', 'pass', 'with', 'as', 'in', 'not', 'and', 'or', 'lambda', 'yield', 'self',
    'fn', 'pub', 'struct', 'impl', 'match', 'mut', 'use', 'mod', 'crate', 'where',
    'func', 'package', 'defer', 'go', 'chan', 'select', 'range',
    'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE', 'JOIN',
    'param', 'foreach', 'Write-Host', 'Get-ChildItem', 'Set-Location', 'echo', 'cd', 'ls',
]);
export function highlightCodeLine(line) {
    // Comments
    const trimmed = line.trimStart();
    if (trimmed.startsWith('//') || trimmed.startsWith('#') || trimmed.startsWith('-- ')) {
        return c.rgb(120, 125, 145, line);
    }
    let out = '';
    let i = 0;
    while (i < line.length) {
        const ch = line[i];
        // String literals
        if (ch === '"' || ch === "'" || ch === '`') {
            const quote = ch;
            let j = i + 1;
            while (j < line.length) {
                if (line[j] === '\\') {
                    j += 2;
                    continue;
                }
                if (line[j] === quote) {
                    j++;
                    break;
                }
                j++;
            }
            out += c.rgb(165, 224, 135, line.slice(i, j));
            i = j;
            continue;
        }
        // Inline comment //
        if (ch === '/' && line[i + 1] === '/') {
            out += c.rgb(120, 125, 145, line.slice(i));
            break;
        }
        // Numbers
        if (/[0-9]/.test(ch) && (i === 0 || !/[a-zA-Z_$]/.test(line[i - 1]))) {
            let j = i + 1;
            while (j < line.length && /[0-9._xXa-fA-F]/.test(line[j]))
                j++;
            out += c.rgb(251, 191, 36, line.slice(i, j));
            i = j;
            continue;
        }
        // Identifiers / Keywords
        if (/[a-zA-Z_$]/.test(ch)) {
            let j = i + 1;
            while (j < line.length && /[a-zA-Z0-9_$-]/.test(line[j]))
                j++;
            const word = line.slice(i, j);
            if (KEYWORDS.has(word)) {
                out += c.rgb(255, 107, 53, c.bold(word));
            }
            else if (line[j] === '(') {
                out += c.rgb(168, 85, 247, word);
            }
            else {
                out += c.rgb(236, 232, 246, word);
            }
            i = j;
            continue;
        }
        out += ch;
        i++;
    }
    return out;
}
export function renderStyledMarkdown(text, enableHighlight = true) {
    const lines = text.split('\n');
    const out = [];
    let inCode = false;
    let codeLang = '';
    for (const raw of lines) {
        const fence = raw.match(/^```([\w-]*)\s*$/);
        if (fence) {
            if (!inCode) {
                inCode = true;
                codeLang = fence[1] || 'code';
                out.push(th('muted', `  ┌── ${th('accent', codeLang)} ${'─'.repeat(Math.max(4, 54 - codeLang.length))}`));
            }
            else {
                inCode = false;
                codeLang = '';
                out.push(th('muted', `  └${'─'.repeat(60)}`));
            }
            continue;
        }
        if (inCode) {
            const rendered = enableHighlight ? highlightCodeLine(raw) : raw;
            out.push(`${th('muted', '  │')} ${rendered}`);
            continue;
        }
        // Headings
        const hMatch = raw.match(/^(#{1,3})\s+(.+)$/);
        if (hMatch) {
            out.push(`  ${th('primary', c.bold(hMatch[2]))}`);
            continue;
        }
        // Blockquotes
        if (raw.startsWith('> ')) {
            out.push(`  ${th('secondary', '┃')} ${th('muted', raw.slice(2))}`);
            continue;
        }
        // Bullet lists
        const bMatch = raw.match(/^(\s*)[-*]\s+(.+)$/);
        if (bMatch) {
            out.push(`  ${bMatch[1]}${th('accent', '•')} ${formatInline(bMatch[2])}`);
            continue;
        }
        out.push(`  ${formatInline(raw)}`);
    }
    return out.join('\n');
}
function formatInline(s) {
    return s
        .replace(/\*\*(.+?)\*\*/g, (_, m) => c.bold(m))
        .replace(/`([^`]+)`/g, (_, m) => c.rgb(251, 191, 36, ` ${m} `));
}
//# sourceMappingURL=highlight.js.map