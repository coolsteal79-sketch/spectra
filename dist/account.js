import * as http from 'node:http';
import { exec } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { getConfigDir, PROVIDERS, saveConfig } from './config.js';
import { AUTH_SITE_BASE, FIREBASE_CONFIG, isFirebaseConfigured, verifyFirebaseIntegrity, } from './firebase-config.js';
import { readEncryptedFile, writeEncryptedFile } from './vault.js';
const SESSION_FILE = join(getConfigDir(), 'session.db');
const LEGACY_SESSION_JSON = join(getConfigDir(), 'session.json');
const SESSION_SALT = 'SPECTRA_SESSION_SEAL_V4';
export function getSessionFile() {
    return SESSION_FILE;
}
function signSession(s) {
    const payload = `${s.uid}|${s.email}|${s.linked}|${s.linkedAt}|${Boolean(s.blocked)}|${SESSION_SALT}`;
    return createHash('sha256').update(payload).digest('hex');
}
export function loadSession() {
    if (!verifyFirebaseIntegrity())
        return null;
    const res = readEncryptedFile(SESSION_FILE);
    if (res.tampered) {
        clearSession();
        return null;
    }
    if (!res.ok || !res.data)
        return null;
    const raw = res.data;
    if (!raw.uid || !raw.linked)
        return null;
    const { sig, ...rest } = raw;
    if (!sig || sig !== signSession(rest)) {
        clearSession();
        return null;
    }
    return rest;
}
export function saveSession(session) {
    const clean = { ...session, sig: signSession(session) };
    writeEncryptedFile(SESSION_FILE, clean);
    if (existsSync(LEGACY_SESSION_JSON)) {
        try {
            rmSync(LEGACY_SESSION_JSON, { force: true });
        }
        catch { /* ignore */ }
    }
}
export function clearSession() {
    if (existsSync(SESSION_FILE))
        rmSync(SESSION_FILE, { force: true });
    if (existsSync(LEGACY_SESSION_JSON))
        rmSync(LEGACY_SESSION_JSON, { force: true });
}
function openExternalUrl(url) {
    if (process.platform === 'win32')
        exec(`start "" "${url}"`);
    else if (process.platform === 'darwin')
        exec(`open "${url}"`);
    else
        exec(`xdg-open "${url}"`);
}
export async function refreshIdToken(session) {
    if (!isFirebaseConfigured() || !session.refreshToken)
        return session;
    if (Date.now() < (session.expiresAt ?? 0) - 60_000)
        return session;
    try {
        const resp = await fetch(`https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(FIREBASE_CONFIG.apiKey)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
                grant_type: 'refresh_token',
                refresh_token: session.refreshToken,
            }),
        });
        if (!resp.ok)
            return session;
        const data = await resp.json();
        if (data.id_token) {
            session.idToken = data.id_token;
            if (data.refresh_token)
                session.refreshToken = data.refresh_token;
            session.expiresAt = Date.now() + Number(data.expires_in ?? 3600) * 1000;
            saveSession(session);
        }
    }
    catch {
        /* keep session offline */
    }
    return session;
}
async function verifyAuthTokenWithServer(session) {
    if (!isFirebaseConfigured())
        return true;
    if (!session.idToken)
        return false;
    try {
        const resp = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_CONFIG.apiKey)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken: session.idToken }),
        });
        if (resp.status === 400 || resp.status === 401)
            return false;
        if (!resp.ok)
            return true;
        const json = await resp.json();
        const u = json.users?.[0];
        if (!u || u.localId !== session.uid || u.disabled || !u.emailVerified)
            return false;
        return true;
    }
    catch {
        return true;
    }
}
function fromFirestoreFields(fields) {
    if (!fields)
        return {};
    const out = {};
    for (const [k, v] of Object.entries(fields)) {
        if ('stringValue' in v)
            out[k] = v.stringValue;
        else if ('booleanValue' in v)
            out[k] = v.booleanValue;
        else if ('integerValue' in v)
            out[k] = Number(v.integerValue);
        else if ('doubleValue' in v)
            out[k] = Number(v.doubleValue);
        else if ('timestampValue' in v)
            out[k] = v.timestampValue;
    }
    return out;
}
export async function syncAccountWithFirestore(cfg) {
    if (!verifyFirebaseIntegrity()) {
        return { linked: false, blocked: true, blockReason: 'Firebase config integrity check failed', session: null };
    }
    let session = loadSession();
    if (!session)
        return { linked: false, blocked: false, session: null };
    if (!isFirebaseConfigured()) {
        return { linked: session.linked, blocked: Boolean(session.blocked), session };
    }
    session = await refreshIdToken(session);
    const tokenOk = await verifyAuthTokenWithServer(session);
    if (!tokenOk) {
        clearSession();
        return { linked: false, blocked: false, session: null };
    }
    try {
        const docUrl = `https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/(default)/documents/users/${encodeURIComponent(session.uid)}`;
        const resp = await fetch(docUrl, {
            headers: { Authorization: `Bearer ${session.idToken}` },
        });
        if (resp.status === 401 || resp.status === 403) {
            return { linked: false, blocked: false, session: null };
        }
        if (!resp.ok) {
            return { linked: session.linked, blocked: Boolean(session.blocked), session };
        }
        const doc = await resp.json();
        const data = fromFirestoreFields(doc.fields);
        const linked = data.linkedCli === true;
        const blocked = Boolean(data.blocked);
        const blockReason = typeof data.blockReason === 'string' ? data.blockReason : '';
        const adminMessage = typeof data.adminMessage === 'string' ? data.adminMessage : '';
        const giftedApiKey = typeof data.giftedApiKey === 'string' ? data.giftedApiKey : '';
        const giftedProvider = typeof data.giftedProvider === 'string' ? data.giftedProvider : '';
        const giftedModel = typeof data.giftedModel === 'string' ? data.giftedModel : '';
        const apiKeyRevokedAt = typeof data.apiKeyRevokedAt === 'string' ? data.apiKeyRevokedAt : '';
        let giftedApplied = false;
        let keyRevoked = false;
        if (apiKeyRevokedAt && apiKeyRevokedAt !== session.apiKeyRevokedAt) {
            cfg.apiKey = '';
            cfg.apiKeyUpdatedAt = new Date().toISOString();
            saveConfig(cfg);
            session.apiKeyRevokedAt = apiKeyRevokedAt;
            session.giftedApiKey = '';
            keyRevoked = true;
        }
        if (giftedApiKey && giftedApiKey !== cfg.apiKey) {
            cfg.apiKey = giftedApiKey;
            if (giftedProvider && PROVIDERS[giftedProvider]) {
                cfg.provider = giftedProvider;
            }
            if (giftedModel)
                cfg.model = giftedModel;
            cfg.apiKeyUpdatedAt = new Date().toISOString();
            saveConfig(cfg);
            session.giftedApiKey = giftedApiKey;
            giftedApplied = true;
        }
        session.linked = linked;
        session.blocked = blocked;
        session.blockReason = blockReason;
        session.adminMessage = adminMessage;
        saveSession(session);
        return { linked, blocked, blockReason, adminMessage, giftedApplied, keyRevoked, session };
    }
    catch {
        return {
            linked: session.linked,
            blocked: Boolean(session.blocked),
            blockReason: session.blockReason,
            adminMessage: session.adminMessage,
            session,
        };
    }
}
export function startBrowserLinkFlow(lang = 'en') {
    return new Promise((resolveFlow) => {
        if (!verifyFirebaseIntegrity()) {
            resolveFlow({ ok: false, reason: 'integrity_failed' });
            return;
        }
        const nonce = randomBytes(16).toString('hex');
        let settled = false;
        const finish = (res) => {
            if (settled)
                return;
            settled = true;
            clearTimeout(timeout);
            server.close();
            resolveFlow(res);
        };
        const server = http.createServer((req, res) => {
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
            res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
            if (req.method === 'OPTIONS') {
                res.writeHead(204);
                res.end();
                return;
            }
            const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
            if (urlObj.pathname === '/callback' && req.method === 'POST') {
                let body = '';
                req.on('data', chunk => { body += chunk; });
                req.on('end', () => {
                    try {
                        const payload = JSON.parse(body || '{}');
                        if (payload.nonce !== nonce) {
                            res.writeHead(403, { 'Content-Type': 'application/json' });
                            res.end(JSON.stringify({ ok: false, error: 'Invalid state' }));
                            return;
                        }
                        if (!payload.approved) {
                            clearSession();
                            res.writeHead(200, { 'Content-Type': 'application/json' });
                            res.end(JSON.stringify({ ok: true, activated: false }));
                            finish({ ok: false, reason: 'declined' });
                            return;
                        }
                        const session = {
                            uid: String(payload.uid || ''),
                            email: String(payload.email || ''),
                            idToken: String(payload.idToken || ''),
                            refreshToken: String(payload.refreshToken || ''),
                            expiresAt: Date.now() + 3500 * 1000,
                            linked: true,
                            linkedAt: new Date().toISOString(),
                        };
                        saveSession(session);
                        res.writeHead(200, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ ok: true, activated: true }));
                        finish({ ok: true, session });
                    }
                    catch {
                        res.writeHead(400);
                        res.end('Bad request');
                    }
                });
                return;
            }
            res.writeHead(404);
            res.end('Not found');
        });
        const timeout = setTimeout(() => finish({ ok: false, reason: 'timeout' }), 5 * 60 * 1000);
        server.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            const authUrl = `${AUTH_SITE_BASE}/auth.html?port=${addr.port}&nonce=${nonce}&lang=${encodeURIComponent(lang)}`;
            console.log(`\n  Sign in & link Spectra ID:\n  ${authUrl}\n`);
            openExternalUrl(authUrl);
        });
    });
}
//# sourceMappingURL=account.js.map