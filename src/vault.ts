import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { arch, homedir, hostname, platform, userInfo } from 'node:os';
import { dirname } from 'node:path';

const ENVELOPE_PREFIX = 'SPECTRA_ENC_V4:';
const APP_PEPPER = 'SP3CTR4_VAULT_GCM_AUTH_KEY_2026_V4';

function getMachineKey(): Buffer {
  let user = 'user';
  try {
    user = userInfo().username;
  } catch {
    /* ignore */
  }
  const seed = `${hostname()}|${homedir()}|${user}|${platform()}|${arch()}|${APP_PEPPER}`;
  return createHash('sha256').update(seed).digest();
}

export function encryptJson(data: unknown): string {
  const key = getMachineKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(data), 'utf-8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  const packed = Buffer.concat([iv, tag, encrypted]).toString('base64');
  return `${ENVELOPE_PREFIX}${packed}`;
}

export interface DecryptResult<T> {
  ok: boolean;
  tampered: boolean;
  data: T | null;
}

export function decryptJson<T>(raw: string): DecryptResult<T> {
  if (!raw || typeof raw !== 'string') {
    return { ok: false, tampered: true, data: null };
  }
  const trimmed = raw.trim();
  if (!trimmed.startsWith(ENVELOPE_PREFIX)) {
    return { ok: false, tampered: true, data: null };
  }
  try {
    const packed = Buffer.from(trimmed.slice(ENVELOPE_PREFIX.length), 'base64');
    if (packed.length < 29) {
      return { ok: false, tampered: true, data: null };
    }
    const iv = packed.subarray(0, 12);
    const tag = packed.subarray(12, 28);
    const ciphertext = packed.subarray(28);
    const decipher = createDecipheriv('aes-256-gcm', getMachineKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return { ok: true, tampered: false, data: JSON.parse(decrypted.toString('utf-8')) as T };
  } catch {
    return { ok: false, tampered: true, data: null };
  }
}

export function writeEncryptedFile(filePath: string, data: unknown): void {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, encryptJson(data), 'utf-8');
}

export function readEncryptedFile<T>(filePath: string): DecryptResult<T> & { missing: boolean } {
  if (!existsSync(filePath)) {
    return { missing: true, ok: false, tampered: false, data: null };
  }
  try {
    const raw = readFileSync(filePath, 'utf-8');
    return { missing: false, ...decryptJson<T>(raw) };
  } catch {
    return { missing: false, ok: false, tampered: true, data: null };
  }
}
