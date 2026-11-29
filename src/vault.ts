import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { arch, homedir, hostname, platform, userInfo } from 'node:os';
import { dirname } from 'node:path';

const MAGIC_V4_TEXT = 'SPECTRA_ENC_V4:';
const BINARY_MAGIC = Buffer.from('SPXDB4\x00\x01', 'binary');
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

function deriveFileKey(salt: Buffer): Buffer {
  return createHmac('sha256', getMachineKey()).update(salt).digest();
}

/** Encrypts structured state into an authenticated binary AES-256-GCM envelope. */
export function encryptVaultBuffer(data: unknown): Buffer {
  const salt = randomBytes(16);
  const key = deriveFileKey(salt);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(data), 'utf-8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([BINARY_MAGIC, salt, iv, tag, encrypted]);
}

export function encryptJson(data: unknown): string {
  const key = getMachineKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(data), 'utf-8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  const packed = Buffer.concat([iv, tag, encrypted]).toString('base64');
  return `${MAGIC_V4_TEXT}${packed}`;
}

export interface DecryptResult<T> {
  ok: boolean;
  tampered: boolean;
  data: T | null;
}

export function decryptBuffer<T>(raw: Buffer): DecryptResult<T> {
  if (!raw || raw.length === 0) {
    return { ok: false, tampered: true, data: null };
  }

  // Current hardened binary format: 8B magic + 16B salt + 12B IV + 16B tag + >=1B ciphertext
  if (raw.length >= 8 && raw.subarray(0, 8).equals(BINARY_MAGIC)) {
    if (raw.length < 53) {
      return { ok: false, tampered: true, data: null };
    }
    try {
      const salt = raw.subarray(8, 24);
      const iv = raw.subarray(24, 36);
      const tag = raw.subarray(36, 52);
      const ciphertext = raw.subarray(52);
      const decipher = createDecipheriv('aes-256-gcm', deriveFileKey(salt), iv);
      decipher.setAuthTag(tag);
      const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      return { ok: true, tampered: false, data: JSON.parse(decrypted.toString('utf-8')) as T };
    } catch {
      return { ok: false, tampered: true, data: null };
    }
  }

  // Backward-compatible legacy text envelope
  return decryptJson<T>(raw.toString('utf-8'));
}

export function decryptJson<T>(raw: string): DecryptResult<T> {
  if (!raw || typeof raw !== 'string') {
    return { ok: false, tampered: true, data: null };
  }
  const trimmed = raw.trim();
  if (!trimmed.startsWith(MAGIC_V4_TEXT)) {
    return { ok: false, tampered: true, data: null };
  }
  try {
    const packed = Buffer.from(trimmed.slice(MAGIC_V4_TEXT.length), 'base64');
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
  writeFileSync(filePath, encryptVaultBuffer(data));
}

export function readEncryptedFile<T>(filePath: string): DecryptResult<T> & { missing: boolean } {
  if (!existsSync(filePath)) {
    return { missing: true, ok: false, tampered: false, data: null };
  }
  try {
    const raw = readFileSync(filePath);
    return { missing: false, ...decryptBuffer<T>(raw) };
  } catch {
    return { missing: false, ok: false, tampered: true, data: null };
  }
}
