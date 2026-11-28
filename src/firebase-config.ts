import { createHash } from 'node:crypto';

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

export const AUTH_SITE_BASE = 'https://coolsteal79-sketch.github.io/spectra';

export const FIREBASE_CONFIG: Readonly<FirebaseWebConfig> = Object.freeze({
  apiKey: '__FIREBASE_API_KEY__',
  authDomain: 'spectra-id-79a4.firebaseapp.com',
  projectId: 'spectra-id-79a4',
  storageBucket: 'spectra-id-79a4.firebasestorage.app',
  messagingSenderId: '__FIREBASE_SENDER_ID__',
  appId: '__FIREBASE_APP_ID__',
});

const INTEGRITY_SALT = 'SPECTRA_FB_SEAL_V31';

export function computeConfigDigest(cfg: FirebaseWebConfig = FIREBASE_CONFIG): string {
  return createHash('sha256')
    .update(`${cfg.projectId}|${cfg.authDomain}|${cfg.apiKey}|${cfg.appId}|${AUTH_SITE_BASE}|${INTEGRITY_SALT}`)
    .digest('hex');
}

// Updated automatically when Firebase SDK config is sealed
export const EXPECTED_CONFIG_DIGEST = '__CONFIG_DIGEST__';

export function isFirebaseConfigured(): boolean {
  return Boolean(
    FIREBASE_CONFIG.apiKey &&
    !FIREBASE_CONFIG.apiKey.startsWith('__') &&
    FIREBASE_CONFIG.projectId
  );
}

export function verifyFirebaseIntegrity(): boolean {
  if (!isFirebaseConfigured()) return true;
  if (!EXPECTED_CONFIG_DIGEST || EXPECTED_CONFIG_DIGEST.startsWith('__')) return true;
  return computeConfigDigest(FIREBASE_CONFIG) === EXPECTED_CONFIG_DIGEST;
}
