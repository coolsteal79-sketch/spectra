// Packages the complete runnable Spectra bundle into website/downloads/spectra-full.zip
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join } from 'node:path';

const root = process.cwd();
const stage = join(root, '.stage-release');
const outDir = join(root, 'website', 'downloads');
const outZip = join(outDir, 'spectra-full.zip');

if (existsSync(stage)) rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
mkdirSync(outDir, { recursive: true });

// Include compiled dist (.js only), assets, launchers, docs, and source
cpSync(join(root, 'dist'), join(stage, 'dist'), {
  recursive: true,
  filter: (src) => !src.endsWith('.map') && !src.endsWith('.d.ts'),
});
cpSync(join(root, 'assets'), join(stage, 'assets'), { recursive: true });

for (const f of ['package.json', 'Spectra.cmd', 'spectra.sh', 'Create-Desktop-Icon.ps1', 'README.md', 'LICENSE']) {
  if (existsSync(join(root, f))) {
    cpSync(join(root, f), join(stage, f));
  }
}

if (existsSync(outZip)) rmSync(outZip, { force: true });

if (process.platform === 'win32') {
  execSync(
    `powershell -NoProfile -Command "Compress-Archive -Path '${stage}\\*' -DestinationPath '${outZip}' -CompressionLevel Optimal -Force"`,
    { stdio: 'inherit' }
  );
} else {
  execSync(`cd "${stage}" && zip -r "${outZip}" .`, { stdio: 'inherit' });
}

rmSync(stage, { recursive: true, force: true });
console.log('Created full bundle:', outZip);
