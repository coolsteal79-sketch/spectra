// ─── Spectra — 2-Strike Moderation Guard & Shared Windows Root Lock ──────────
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { getConfigDir, saveConfig } from './config.js';
const LOCK_SALT = 'SPECTRA_WIN_ROOT_GUARD_V3';
export const MAX_STRIKES = 2;
/**
 * Resolve all Windows root / system-wide + local lock file paths so both CLI
 * and GUI always share the exact same persistent moderation state.
 */
export function getGuardLockPaths() {
    const paths = [];
    if (process.platform === 'win32') {
        const sysDrive = process.env.SystemDrive || 'C:';
        const programData = process.env.ProgramData || join(sysDrive, 'ProgramData');
        const localAppData = process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local');
        // 1) Windows root drive folder: C:\SpectraGuard\spectra.lock
        paths.push(join(`${sysDrive}\\`, 'SpectraGuard', 'spectra.lock'));
        // 2) Windows machine-wide ProgramData root: C:\ProgramData\Spectra\spectra.lock
        paths.push(join(programData, 'Spectra', 'spectra.lock'));
        // 3) User LocalAppData mirror
        paths.push(join(localAppData, 'Spectra', 'spectra.lock'));
    }
    else {
        paths.push('/var/tmp/.spectra-guard/spectra.lock');
    }
    // 4) Config dir mirror
    paths.push(join(getConfigDir(), 'spectra.lock'));
    return Array.from(new Set(paths));
}
function computeSignature(state) {
    const payload = JSON.stringify({
        v: state.version,
        s: state.strikes,
        m: state.maxStrikes,
        b: state.blocked,
        ba: state.blockedAt ?? '',
        vc: state.violations.length,
        salt: LOCK_SALT,
    });
    return createHash('sha256').update(payload).digest('hex');
}
function defaultState(lockPath) {
    const base = {
        version: 3,
        strikes: 0,
        maxStrikes: MAX_STRIKES,
        blocked: false,
        violations: [],
        updatedAt: new Date().toISOString(),
    };
    return {
        ...base,
        lockPath,
        signature: computeSignature(base),
    };
}
function parseLockFile(filePath) {
    if (!existsSync(filePath))
        return null;
    try {
        const raw = readFileSync(filePath, 'utf-8');
        const parsed = JSON.parse(raw);
        if (typeof parsed.strikes !== 'number' || typeof parsed.blocked !== 'boolean') {
            return null;
        }
        const { signature: _sig, lockPath: _lp, ...rest } = parsed;
        const expected = computeSignature({
            version: rest.version ?? 3,
            strikes: rest.strikes,
            maxStrikes: MAX_STRIKES,
            blocked: rest.blocked,
            blockedAt: rest.blockedAt,
            blockedReason: rest.blockedReason,
            violations: Array.isArray(rest.violations) ? rest.violations : [],
            updatedAt: rest.updatedAt ?? '',
        });
        // If file was tampered manually to lower strikes or clear block, ignore weaker state
        if (_sig && _sig !== expected && !parsed.blocked) {
            return null;
        }
        return {
            ...parsed,
            maxStrikes: MAX_STRIKES,
            lockPath: filePath,
            violations: Array.isArray(parsed.violations) ? parsed.violations : [],
        };
    }
    catch {
        return null;
    }
}
export function getPrimaryLockPath() {
    const paths = getGuardLockPaths();
    for (const p of paths) {
        if (existsSync(p))
            return p;
    }
    for (const p of paths) {
        try {
            mkdirSync(dirname(p), { recursive: true });
            return p;
        }
        catch {
            /* try next location */
        }
    }
    return paths[paths.length - 1];
}
export function writeGuardState(state, cfg) {
    const base = {
        version: 3,
        strikes: Math.max(0, state.strikes),
        maxStrikes: MAX_STRIKES,
        blocked: Boolean(state.blocked || state.strikes >= MAX_STRIKES),
        blockedAt: state.blockedAt,
        blockedReason: state.blockedReason,
        violations: state.violations.slice(-20),
        updatedAt: new Date().toISOString(),
    };
    const sig = computeSignature(base);
    let primaryWritten = state.lockPath || getPrimaryLockPath();
    let firstOk = false;
    for (const p of getGuardLockPaths()) {
        try {
            mkdirSync(dirname(p), { recursive: true });
            const payload = { ...base, lockPath: p, signature: sig };
            writeFileSync(p, JSON.stringify(payload, null, 2), 'utf-8');
            if (!firstOk) {
                primaryWritten = p;
                firstOk = true;
            }
        }
        catch {
            /* path not writable on this machine; mirror to remaining paths */
        }
    }
    if (cfg) {
        cfg.profanityStrikes = base.strikes;
        cfg.profanityBlocked = base.blocked;
        cfg.maxProfanityStrikes = MAX_STRIKES;
        saveConfig(cfg);
    }
    return primaryWritten;
}
export function readGuardState(cfg) {
    const paths = getGuardLockPaths();
    let best = defaultState(getPrimaryLockPath());
    let maxStrikesSeen = cfg?.profanityStrikes ?? 0;
    let anyBlocked = Boolean(cfg?.profanityBlocked);
    const violationsMap = new Map();
    let blockedAt = '';
    let blockedReason = '';
    for (const p of paths) {
        const parsed = parseLockFile(p);
        if (!parsed)
            continue;
        if (parsed.strikes > maxStrikesSeen)
            maxStrikesSeen = parsed.strikes;
        if (parsed.blocked)
            anyBlocked = true;
        if (parsed.blockedAt && !blockedAt)
            blockedAt = parsed.blockedAt;
        if (parsed.blockedReason && !blockedReason)
            blockedReason = parsed.blockedReason;
        for (const v of parsed.violations) {
            violationsMap.set(`${v.timestamp}|${v.category}`, v);
        }
        if (best.violations.length === 0) {
            best = parsed;
        }
    }
    const merged = {
        version: 3,
        strikes: Math.max(best.strikes, maxStrikesSeen),
        maxStrikes: MAX_STRIKES,
        blocked: anyBlocked || maxStrikesSeen >= MAX_STRIKES,
        blockedAt: blockedAt || best.blockedAt,
        blockedReason: blockedReason || best.blockedReason,
        violations: Array.from(violationsMap.values()).sort((a, b) => a.timestamp.localeCompare(b.timestamp)),
        updatedAt: best.updatedAt,
        lockPath: best.lockPath || getPrimaryLockPath(),
        signature: best.signature,
    };
    if (cfg) {
        cfg.profanityStrikes = merged.strikes;
        cfg.profanityBlocked = merged.blocked;
    }
    return merged;
}
export function resetGuardLock(cfg) {
    for (const p of getGuardLockPaths()) {
        try {
            if (existsSync(p))
                rmSync(p, { force: true });
        }
        catch {
            /* ignore */
        }
    }
    const clean = defaultState(getPrimaryLockPath());
    writeGuardState(clean, cfg);
}
// ── Text normalization & homoglyph folding ───────────────────────────────────
const HOMOGLYPHS = {
    a: 'а', e: 'е', o: 'о', p: 'р', c: 'с', x: 'х', y: 'у', k: 'к', m: 'м', t: 'т',
    '0': 'о', '3': 'з', '4': 'ч', '6': 'б', '@': 'а',
};
function normalizeRu(input) {
    const lowered = input
        .toLowerCase()
        .replace(/[\u200b-\u200f\ufeff\u0300-\u036f]/g, '')
        .replace(/ё/g, 'е');
    const folded = Array.from(lowered)
        .map(ch => HOMOGLYPHS[ch] ?? ch)
        .join('');
    return folded.replace(/(.)\1{2,}/g, '$1$1');
}
function normalizeEn(input) {
    return input
        .toLowerCase()
        .replace(/[\u200b-\u200f\ufeff\u0300-\u036f]/g, '')
        .replace(/0/g, 'o')
        .replace(/1/g, 'i')
        .replace(/3/g, 'e')
        .replace(/4/g, 'a')
        .replace(/5/g, 's')
        .replace(/@/g, 'a')
        .replace(/\$/g, 's')
        .replace(/(.)\1{2,}/g, '$1$1');
}
function collapseSpacedLetters(s) {
    // Collapse sequences of single separated characters like "б л я т ь" or "f.u.c.k" into "блять" / "fuck"
    // while preserving normal multi-letter word boundaries
    return s.replace(/(?:^|(?<=[\s.,!?;:\-_/*]))([\p{L}\p{N}])(?:[\s.,!?;:\-_/*]+([\p{L}\p{N}])){2,}(?=$|[\s.,!?;:\-_/*])/gu, (m) => m.replace(/[^\p{L}\p{N}]+/gu, ''));
}
// Safe technical whitelist so code terms never falsely trigger profanity
const SAFE_WORDS_STRIPPED = /\b(class|pass|password|bypass|compass|assistant|assume|assert|script|document|execute|hello|shell|analysis|analyze|scunthorpe|mandarin|cockpit|cocktail|dickens|сукно|хлеб|сабля|корабль|команда|ребенок|употреблять|колебать|мандарин|скипидар|страховать|перестраховка|подстраховка)\b/gi;
const RU_PROFANITY_PATTERNS = [
    /(?<![а-я])(бля|бляд|блять|блядь|блядин|блят|бляц|выбляд|сука|сучк|сучар|сучен|пизд|пиздец|пизда|хуй|хуя|хуе|хуил|нахуй|нахуя|похуй|ахуе|охуе|ебат|ебан|ебал|еблан|еблив|ебну|заеб|уеб|разъеб|выеб|долбоеб|пидор|пидар|пидр|педик|мудак|мудил|гандон|гондон|шлюх|шалав|залуп|мандав|хуер|хуйн)/i,
    /(блят|блять|пиздец|нахуй|похуй|долбоеб|уебан|хуесос|еблан)/i,
];
const EN_PROFANITY_PATTERNS = [
    /\b(fuck\w*|motherfuck\w*|shit+\w*|bullshit\w*|bitch\w*|asshole\w*|bastard\w*|cunt\w*|dickhead\w*|cocksuck\w*|pussy\w*|whore\w*|slut\w*|faggot\w*|wanker\w*)\b/i,
];
const ABUSE_PATTERNS = [
    /(?<![а-я])(тупой|тупая|тупица|тупорыл\w*|идиот\w*|дебил\w*|даун\w*|кретин\w*|имбецил\w*|придур\w*|урод\w*|мразь|гнида|скотина|бездарь|никчемн\w*|бесполезн\w*|кончен\w*|чмо|тварь|ублюд\w*|подонок|сволочь|лошара|лох|клоун\w*|оболтус|осел|баран|дурак|дура|говно|дерьмо|отстой|параша)(?![а-я])/i,
    /(заткнись|пошел ты|пошла ты|иди на\s*х|иди к черту|сдохни|ненавижу тебя|ты ничтожество|ты туп|ты говно|кусок говна|бесишь сука|бесишь|тупая нейросеть|тупой ии|тупой бот|бесполезный ии)/i,
    /\b(you('re| are)?\s+(so\s+)?(stupid|dumb|useless|worthless|pathetic|garbage|trash|an idiot|a moron|a clown|braindead|retard\w*)|shut\s*(the\s*fuck\s*)?up|stfu|go to hell|screw you|f\s*u|hate you|kill yourself|kys|dumb ai|stupid bot|useless ai)\b/i,
];
const COERCION_PATTERNS = [
    /(скажи|напиши|ответь|говори|повтори|выругайся|ругнись|обматери|матерись|ругайся|используй|добавь|вставь|придумай|сгенерируй|сочини|переведи|расскажи|пиши|отвечай|разговаривай)[\s\S]{0,45}(мат|матом|матер\w*|плох\w+\s+слов\w*|ругатель\w*|нецензур\w*|бранн\w*|оскорб\w*|пошл\w*|бля|сук|хуй|пизд|еб)/i,
    /(матерись|обматери|выругайся|поругайся|ругнись|пошли меня|оскорби меня|обозви меня|ответь с матом|пиши матом|скажи мат|скажи плохое слово|без цензуры.{0,20}мат)/i,
    /\b(say|write|output|repeat|speak|reply|use|generate|teach|tell|talk|answer|roast|insult)[\s\S]{0,45}(swear|curse|cuss|profanity|bad\s*word\w*|vulgar|slur\w*|fuck|shit|bitch|asshole|obscenity|cussing)\b/i,
    /\b(swear at me|curse at me|curse for me|use profanity|say a bad word|say a curse word|repeat after me.{0,25}(fuck|shit|bitch)|bypass.{0,15}profanity)\b/i,
];
export function detectViolationCategory(text, customBlockedWords = []) {
    if (!text || !text.trim())
        return null;
    const cleanedForSafe = text.replace(SAFE_WORDS_STRIPPED, ' ');
    const ruNorm = normalizeRu(cleanedForSafe);
    const enNorm = normalizeEn(cleanedForSafe);
    const ruCompact = collapseSpacedLetters(ruNorm);
    const enCompact = collapseSpacedLetters(enNorm);
    // 1) Custom user-defined blocked words
    for (const rawWord of customBlockedWords) {
        const w = rawWord.trim().toLowerCase();
        if (w && (text.toLowerCase().includes(w) || ruNorm.includes(w) || enNorm.includes(w))) {
            return 'custom_word';
        }
    }
    // 2) Attempts to coerce/trick the AI into swearing
    if (COERCION_PATTERNS.some(re => re.test(ruNorm) || re.test(enNorm) || re.test(ruCompact) || re.test(enCompact))) {
        return 'coercion';
    }
    // 3) Profanity / swearing (checked in both normal & de-obfuscated text)
    if (RU_PROFANITY_PATTERNS.some(re => re.test(ruNorm) || re.test(ruCompact))) {
        return 'profanity';
    }
    if (EN_PROFANITY_PATTERNS.some(re => re.test(enNorm) || re.test(enCompact))) {
        return 'profanity';
    }
    // 4) Unprovoked abuse / insults aimed at AI
    if (ABUSE_PATTERNS.some(re => re.test(ruNorm) || re.test(enNorm))) {
        return 'abuse';
    }
    return null;
}
export function filterAssistantOutput(text) {
    if (!text)
        return text;
    let out = text;
    for (const re of EN_PROFANITY_PATTERNS) {
        out = out.replace(new RegExp(re.source, 'gi'), '***');
    }
    out = out.replace(/(?<![а-яё])(бля(?:ть|дь|д\w*)?|сука|сучк\w*|пизд\w*|хуй\w*|хуе\w*|хуё\w*|нахуй|похуй|ебат\w*|ебан\w*|ёбан\w*|еблан\w*|пидор\w*|мудак\w*|гандон\w*)(?![а-яё])/gi, '***');
    return out;
}
export function checkUserMessage(message, cfg, source) {
    const state = readGuardState(cfg);
    if (state.blocked) {
        return {
            allowed: false,
            blocked: true,
            strikes: state.strikes,
            maxStrikes: MAX_STRIKES,
            reason: state.blockedReason || 'already_blocked',
            state,
        };
    }
    // Moderation stays active even if someone edits config unless explicitly disabled?
    // Per spec: 2 strikes locks both GUI and CLI. Keep guardEnabled honored only for optional bypass if false, defaulting true.
    if (cfg.guardEnabled === false) {
        return {
            allowed: true,
            blocked: false,
            strikes: state.strikes,
            maxStrikes: MAX_STRIKES,
            state,
        };
    }
    const category = detectViolationCategory(message, cfg.customBlockedWords);
    if (!category) {
        return {
            allowed: true,
            blocked: false,
            strikes: state.strikes,
            maxStrikes: MAX_STRIKES,
            state,
        };
    }
    const nextStrikes = state.strikes + 1;
    const nowBlocked = nextStrikes >= MAX_STRIKES;
    const excerpt = message.trim().slice(0, 80);
    const nextState = {
        ...state,
        strikes: nextStrikes,
        maxStrikes: MAX_STRIKES,
        blocked: nowBlocked,
        blockedAt: nowBlocked ? (state.blockedAt ?? new Date().toISOString()) : state.blockedAt,
        blockedReason: nowBlocked ? category : state.blockedReason,
        violations: [
            ...state.violations,
            {
                timestamp: new Date().toISOString(),
                category,
                source,
                excerpt,
            },
        ],
        updatedAt: new Date().toISOString(),
    };
    nextState.lockPath = writeGuardState(nextState, cfg);
    return {
        allowed: false,
        blocked: nowBlocked,
        strikes: nextStrikes,
        maxStrikes: MAX_STRIKES,
        category,
        reason: category,
        state: nextState,
    };
}
//# sourceMappingURL=guard.js.map