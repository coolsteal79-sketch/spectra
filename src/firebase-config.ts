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
  apiKey: 'AIzaSyAun6sIlYbDScQJZ5s3mwWTaCCaSriRzC8',
  authDomain: 'spectra-f48c3.firebaseapp.com',
  projectId: 'spectra-f48c3',
  storageBucket: 'spectra-f48c3.firebasestorage.app',
  messagingSenderId: '1060352907632',
  appId: '1:1060352907632:web:b25c8c290e7653fc9bd7b5',
});

const INTEGRITY_SALT = 'SPECTRA_FB_SEAL_V31';

export function computeConfigDigest(cfg: FirebaseWebConfig = FIREBASE_CONFIG): string {
  return createHash('sha256')
    .update(`${cfg.projectId}|${cfg.authDomain}|${cfg.apiKey}|${cfg.appId}|${AUTH_SITE_BASE}|${INTEGRITY_SALT}`)
    .digest('hex');
}

export const EXPECTED_CONFIG_DIGEST = 'd660601a4a6b70257dd45298b788db28ea21c558130252b2e9e03682ab417539';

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
