const ESC = '\x1b[';
const RESET = `${ESC}0m`;
export const c = {
    reset: RESET,
    bold: (s) => `${ESC}1m${s}${RESET}`,
    dim: (s) => `${ESC}2m${s}${RESET}`,
    italic: (s) => `${ESC}3m${s}${RESET}`,
    underline: (s) => `${ESC}4m${s}${RESET}`,
    red: (s) => `${ESC}31m${s}${RESET}`,
    green: (s) => `${ESC}32m${s}${RESET}`,
    yellow: (s) => `${ESC}33m${s}${RESET}`,
    rgb: (r, g, b, s) => `${ESC}38;2;${r};${g};${b}m${s}${RESET}`,
    bgRgb: (r, g, b, s) => `${ESC}48;2;${r};${g};${b}m${s}${RESET}`,
};
export const THEMES = {
    solar_obsidian: {
        name: '🔥 Solar Obsidian (Default)',
        primary: [255, 107, 53],
        secondary: [168, 85, 247],
        accent: [251, 191, 36],
        muted: [147, 139, 166],
        success: [52, 211, 153],
        error: [251, 73, 100],
        warning: [251, 191, 36],
    },
    crimson_eclipse: {
        name: '🌑 Crimson Eclipse',
        primary: [244, 63, 94],
        secondary: [251, 146, 60],
        accent: [253, 224, 71],
        muted: [156, 128, 138],
        success: [74, 222, 128],
        error: [255, 65, 85],
        warning: [251, 191, 36],
    },
    aurora_emerald: {
        name: '🌌 Aurora Emerald',
        primary: [16, 185, 129],
        secondary: [139, 92, 246],
        accent: [110, 231, 183],
        muted: [125, 148, 145],
        success: [52, 211, 153],
        error: [248, 113, 113],
        warning: [251, 191, 36],
    },
    velvet_indigo: {
        name: '🔮 Velvet Indigo',
        primary: [129, 140, 248],
        secondary: [244, 114, 182],
        accent: [192, 132, 252],
        muted: [134, 136, 175],
        success: [52, 211, 153],
        error: [251, 113, 133],
        warning: [250, 204, 21],
    },
    cyber_amber: {
        name: '⚡ Cyber Amber',
        primary: [245, 158, 11],
        secondary: [234, 88, 12],
        accent: [254, 240, 138],
        muted: [160, 140, 110],
        success: [132, 204, 22],
        error: [239, 68, 68],
        warning: [250, 204, 21],
    },
    nordic_frost: {
        name: '❄️ Nordic Frost',
        primary: [125, 211, 252],
        secondary: [148, 163, 184],
        accent: [224, 242, 254],
        muted: [120, 140, 165],
        success: [94, 234, 212],
        error: [251, 113, 133],
        warning: [253, 224, 71],
    },
    tokyo_night: {
        name: '🌃 Tokyo Night',
        primary: [122, 162, 247],
        secondary: [187, 154, 247],
        accent: [255, 158, 100],
        muted: [120, 124, 153],
        success: [158, 206, 106],
        error: [247, 118, 142],
        warning: [224, 175, 104],
    },
    monokai_pro: {
        name: '🎯 Monokai Pro',
        primary: [255, 97, 136],
        secondary: [169, 220, 118],
        accent: [255, 216, 102],
        muted: [147, 146, 147],
        success: [169, 220, 118],
        error: [255, 97, 136],
        warning: [252, 152, 103],
    },
    sakura_dark: {
        name: '🌸 Sakura Dark',
        primary: [249, 168, 212],
        secondary: [192, 132, 252],
        accent: [253, 164, 175],
        muted: [158, 132, 155],
        success: [110, 231, 183],
        error: [251, 113, 133],
        warning: [253, 224, 71],
    },
    matrix_phosphor: {
        name: '💚 Matrix Phosphor',
        primary: [34, 197, 94],
        secondary: [16, 185, 129],
        accent: [163, 230, 53],
        muted: [80, 130, 95],
        success: [74, 222, 128],
        error: [248, 113, 113],
        warning: [250, 204, 21],
    },
};
let activeTheme = THEMES.solar_obsidian;
export function setTheme(name) {
    activeTheme = THEMES[name] ?? THEMES.solar_obsidian;
}
export function getActiveTheme() {
    return activeTheme;
}
export function th(type, s) {
    const color = activeTheme[type];
    return c.rgb(color[0], color[1], color[2], s);
}
/** Smooth horizontal RGB gradient across text */
export function gradientText(text, from = activeTheme.primary, to = activeTheme.secondary) {
    const chars = Array.from(text);
    const len = Math.max(1, chars.length - 1);
    return chars
        .map((ch, idx) => {
        if (ch === ' ')
            return ch;
        const ratio = idx / len;
        const r = Math.round(from[0] + (to[0] - from[0]) * ratio);
        const g = Math.round(from[1] + (to[1] - from[1]) * ratio);
        const b = Math.round(from[2] + (to[2] - from[2]) * ratio);
        return c.rgb(r, g, b, ch);
    })
        .join('');
}
export function stripAnsi(s) {
    return s.replace(/\x1b\[[0-9;]*m/g, '');
}
export function getLogo() {
    const word = [
        '  ███████╗██████╗ ███████╗ ██████╗████████╗██████╗  █████╗ ',
        '  ██╔════╝██╔══██╗██╔════╝██╔════╝╚══██╔══╝██╔══██╗██╔══██╗',
        '  ███████╗██████╔╝█████╗  ██║        ██║   ██████╔╝███████║',
        '  ╚════██║██╔═══╝ ██╔══╝  ██║        ██║   ██╔══██╗██╔══██║',
        '  ███████║██║     ███████╗╚██████╗   ██║   ██║  ██║██║  ██║',
        '  ╚══════╝╚═╝     ╚══════╝ ╚═════╝   ╚═╝   ╚═╝  ╚═╝╚═╝  ╚═╝',
    ];
    const prism = [
        '     ◆     ',
        '    ╱▓╲    ',
        '   ╱▓▒░╲   ',
        '  ╱▓▒░>_╲  ',
        ' ╱━━━━━━━╲ ',
        '  ╲─────╱  ',
    ];
    const artLines = word.map((w, i) => {
        const left = gradientText(prism[i], activeTheme.accent, activeTheme.secondary);
        const right = gradientText(w, activeTheme.primary, activeTheme.secondary);
        return `  ${left}${right}`;
    });
    const badge = `  ${th('accent', '◈ SPECTRA v3.0')} ${th('muted', '·')} ${th('primary', '20 Languages')} ${th('muted', '·')} ${th('secondary', '10 Themes')} ${th('muted', '·')} ${th('success', 'Windows Guard')}`;
    return [
        '',
        th('muted', '  ╭' + '─'.repeat(72) + '╮'),
        ...artLines,
        '',
        `     ${badge}`,
        th('muted', '  ╰' + '─'.repeat(72) + '╯'),
        '',
    ].join('\n');
}
export function box(title, lines, width = 74) {
    const cleanTitleLen = stripAnsi(title).length;
    const top = th('muted', '  ╭─ ') +
        th('accent', c.bold(title)) +
        th('muted', ' ' + '─'.repeat(Math.max(1, width - cleanTitleLen - 5)) + '╮');
    const bot = th('muted', '  ╰' + '─'.repeat(width - 2) + '╯');
    const body = lines.map((l) => {
        const pad = Math.max(0, width - stripAnsi(l).length - 4);
        return th('muted', '  │ ') + l + ' '.repeat(pad) + th('muted', '│');
    });
    return [top, ...body, bot].join('\n');
}
export function separator(text, width = 72) {
    if (text) {
        const cleanLen = stripAnsi(text).length;
        return th('muted', `  ── ${text} ${'─'.repeat(Math.max(2, width - cleanLen - 6))}`);
    }
    return th('muted', '  ' + '─'.repeat(width));
}
export function promptPrefix(mode, shell, dir, style = 'prism') {
    const modeBadge = mode === 'turbo' ? th('warning', '⚡TURBO')
        : mode === 'dry-run' ? th('accent', '🧪DRY')
            : th('primary', '👁VIS');
    const sh = shell === 'powershell' ? 'ps' : shell === 'cmd' ? 'cmd' : 'sh';
    if (style === 'minimal') {
        return `\n  ${th('primary', dir)} ${th('accent', '›')} `;
    }
    if (style === 'powerline') {
        return `\n  ${th('secondary', '◈ spectra')} ${th('muted', '')} ${th('primary', dir)} ${th('muted', '')} ${modeBadge}${th('muted', ':')}${th('accent', sh)} ${th('primary', '❯')} `;
    }
    if (style === 'cyber') {
        return `\n  ${th('muted', '[')}${th('accent', 'SPECTRA')}${th('muted', '|')}${th('primary', dir)}${th('muted', '|')}${modeBadge}${th('muted', ']')}\n  ${th('secondary', '└─▶')} `;
    }
    // prism (default)
    return `\n  ${gradientText('◆ spectra')} ${th('muted', 'in')} ${th('primary', dir)} ${th('muted', '[')}${modeBadge}${th('muted', '·')}${th('secondary', sh)}${th('muted', ']')}\n  ${th('accent', '❯')} `;
}
export function playBell(enabled) {
    if (enabled)
        process.stdout.write('\x07');
}
export class ThinkingHUD {
    interval = null;
    frame = 0;
    startTime = 0;
    phaseText = '';
    thoughtPreview = '';
    style = 'prism_hud';
    tokenEst = 0;
    start(initialText, style = 'prism_hud') {
        this.stop();
        this.startTime = Date.now();
        this.phaseText = initialText;
        this.thoughtPreview = '';
        this.tokenEst = 0;
        this.style = style;
        process.stdout.write('\x1b[?25l');
        const frames = style === 'cyber_matrix'
            ? ['[■□□]', '[□■□]', '[□□■]', '[□■□]']
            : style === 'neural_stream'
                ? ['◌', '◎', '◉', '◎']
                : style === 'minimal_zen'
                    ? ['·', '•', '●', '•']
                    : ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
        this.interval = setInterval(() => {
            const elapsed = ((Date.now() - this.startTime) / 1000).toFixed(1);
            const spin = frames[this.frame % frames.length];
            const tokInfo = this.tokenEst > 0 ? ` · ${this.tokenEst} tok` : '';
            const preview = this.thoughtPreview ? ` │ ${this.thoughtPreview}` : '';
            const line = `  ${th('primary', spin)} ${th('accent', `[${elapsed}s${tokInfo}]`)} ${th('secondary', this.phaseText)}${th('muted', preview)}`;
            process.stdout.write(`\r\x1b[K${line.slice(0, 150)}`);
            this.frame++;
        }, 90);
    }
    updatePhase(text) {
        this.phaseText = text;
    }
    pushThought(chunk) {
        this.tokenEst += Math.max(1, Math.round(chunk.length / 4));
        const single = (this.thoughtPreview + chunk).replace(/\s+/g, ' ').trim();
        this.thoughtPreview = single.length > 52 ? '…' + single.slice(-51) : single;
    }
    stop() {
        if (this.interval) {
            clearInterval(this.interval);
            this.interval = null;
            process.stdout.write('\r\x1b[K');
            process.stdout.write('\x1b[?25h');
        }
    }
}
export async function animateLogo() {
    const frames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
    const steps = [
        'Booting Spectra Core v3.0...',
        'Synchronizing Windows Guard Lock...',
        'Loading 20 Languages & 10 Palettes...',
        'Mounting Live Reasoning Streamer & Multi-Shell...',
        'Spectra Ready.',
    ];
    for (let i = 0; i < steps.length; i++) {
        const pct = Math.round(((i + 1) / steps.length) * 100);
        const fill = Math.round(((i + 1) / steps.length) * 16);
        const bar = th('primary', '█'.repeat(fill)) + th('muted', '░'.repeat(16 - fill));
        process.stdout.write(`\r\x1b[K  ${th('accent', frames[i % frames.length])} [${bar}] ${th('primary', `${pct}%`)} ${th('muted', steps[i])}`);
        await new Promise(r => setTimeout(r, 55));
    }
    process.stdout.write('\r\x1b[K');
    for (const line of getLogo().split('\n')) {
        console.log(line);
        await new Promise(r => setTimeout(r, 14));
    }
}
export function selectMenu(title, options, defaultIndex = 0) {
    return new Promise((resolve) => {
        if (!process.stdin.isTTY || options.length === 0) {
            resolve(options[Math.max(0, defaultIndex)]?.value);
            return;
        }
        const pageSize = 14;
        let selected = Math.max(0, Math.min(defaultIndex, options.length - 1));
        const wasRaw = process.stdin.isRaw;
        let renderedLines = 0;
        const render = (first = false) => {
            if (!first && renderedLines > 0) {
                process.stdout.write(`\x1b[${renderedLines}A`);
            }
            const start = Math.max(0, Math.min(selected - Math.floor(pageSize / 2), Math.max(0, options.length - pageSize)));
            const slice = options.slice(start, start + pageSize);
            const lines = [];
            lines.push(`  ${th('accent', '◈')} ${c.bold(title)} ${th('muted', `(↑/↓ + Enter${options.length > pageSize ? `, ${selected + 1}/${options.length}` : ''})`)}`);
            for (let i = 0; i < slice.length; i++) {
                const realIdx = start + i;
                const opt = slice[i];
                const isSel = realIdx === selected;
                const prefix = isSel ? th('primary', '  ❯ ') : '    ';
                const label = isSel ? th('primary', c.bold(opt.label)) : th('muted', opt.label);
                const hint = opt.hint ? th('muted', ` — ${opt.hint}`) : '';
                lines.push(`${prefix}${label}${hint}`);
            }
            lines.push('');
            for (const l of lines) {
                process.stdout.write(`\r\x1b[K${l}\n`);
            }
            renderedLines = lines.length;
        };
        process.stdout.write('\x1b[?25l');
        render(true);
        process.stdin.setRawMode(true);
        process.stdin.resume();
        const cleanup = () => {
            process.stdin.removeListener('data', onData);
            if (process.stdin.isTTY)
                process.stdin.setRawMode(wasRaw ?? false);
            process.stdout.write('\x1b[?25h');
        };
        const onData = (buf) => {
            const key = buf.toString('utf8');
            if (key === '\x03') {
                cleanup();
                process.exit(0);
            }
            if (key === '\r' || key === '\n') {
                cleanup();
                resolve(options[selected].value);
                return;
            }
            if (key === '\x1b[A' || key === 'k') {
                selected = (selected - 1 + options.length) % options.length;
                render(false);
            }
            else if (key === '\x1b[B' || key === 'j') {
                selected = (selected + 1) % options.length;
                render(false);
            }
        };
        process.stdin.on('data', onData);
    });
}
//# sourceMappingURL=ui.js.map