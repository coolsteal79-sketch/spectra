import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const buildDir = join(root, '.build-sea');
const releaseDir = join(root, 'release');

if (existsSync(buildDir)) rmSync(buildDir, { recursive: true, force: true });
mkdirSync(buildDir, { recursive: true });
mkdirSync(releaseDir, { recursive: true });

// 1) Bundle ESM TypeScript output into a single CommonJS entry for Node SEA
execSync(
  `npx esbuild dist/index.js --bundle --platform=node --format=cjs --outfile="${join(buildDir, 'spectra.cjs')}"`,
  { stdio: 'inherit' }
);

// 2) Write SEA config embedding gui.html
const seaConfig = {
  main: join(buildDir, 'spectra.cjs'),
  output: join(releaseDir, 'Spectra.exe'),
  disableExperimentalSEAWarning: true,
  useCodeCache: true,
  assets: {
    'gui.html': join(root, 'assets', 'gui.html'),
  },
};
const seaConfigPath = join(buildDir, 'sea-config.json');
writeFileSync(seaConfigPath, JSON.stringify(seaConfig, null, 2), 'utf-8');

// 3) Build single executable using Node 26 built-in --build-sea
execSync(`node --build-sea "${seaConfigPath}"`, { stdio: 'inherit' });

rmSync(buildDir, { recursive: true, force: true });
console.log('Built standalone executable:', join(releaseDir, 'Spectra.exe'));
