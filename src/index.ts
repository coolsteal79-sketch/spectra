#!/usr/bin/env node
// ─── Spectra AI — Entry Point ──────────────────────────────────────────────────
import * as readline from 'node:readline';
import { existsSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadConfig, saveConfig, getConfigDir, getConfigFile } from './config.js';
import { resetGuardLock } from './guard.js';
import { setLang } from './i18n.js';
import { setTheme } from './ui.js';
import { runSetup, startRepl } from './cli.js';
import { launchGui } from './gui.js';
import type { LangCode, ShellType, ThemeName, ThinkingStyle } from './types.js';

const args = process.argv.slice(2);
const hasFlag = (...flags: string[]) => flags.some(f => args.includes(f));
const getFlagValue = (flag: string): string | undefined => {
  const idx = args.indexOf(flag);
  return idx !== -1 && idx + 1 < args.length ? args[idx + 1] : undefined;
};

if (hasFlag('--uninstall')) {
  const configDir = getConfigDir();
  if (existsSync(configDir)) rmSync(configDir, { recursive: true, force: true });
  console.log('Spectra config directory removed.');
  process.exit(0);
}

if (hasFlag('--version', '-v')) {
  console.log('Spectra AI v3.0.0');
  process.exit(0);
}

if (hasFlag('--help', '-h')) {
  console.log(`
  Spectra AI v3.0.0 — Terminal & Studio AI Coding Engine

  Usage:
    spectra                       Start interactive CLI
    spectra --gui                 Launch Spectra Studio GUI
    spectra --turbo               Start in Turbo mode (auto-execute)
    spectra --visibility          Start in Visibility mode (confirm commands)
    spectra --dry-run             Preview commands without executing
    spectra -w <path>             Set workspace folder
    spectra --shell <ps|cmd|bash> Set active shell
    spectra --theme <name>        Set theme (solar_obsidian, crimson_eclipse, ...)
    spectra --lang <code>         Set language (en, ru, uk, es, de, ...)
    spectra --style <name>        Set thinking style (prism_hud, neural_stream, ...)
    spectra --version             Show version
  `);
  process.exit(0);
}

let cfg = loadConfig();

if (hasFlag('--unlock-guard')) {
  resetGuardLock(cfg);
  console.log('Spectra Windows Guard lock cleared.');
  process.exit(0);
}

if (hasFlag('--turbo')) cfg.mode = 'turbo';
if (hasFlag('--visibility')) cfg.mode = 'visibility';
if (hasFlag('--dry-run')) cfg.mode = 'dry-run';

const wsArg = getFlagValue('-w') ?? getFlagValue('--workspace');
if (wsArg && existsSync(resolve(wsArg))) cfg.workspace = resolve(wsArg);

const shellArg = getFlagValue('--shell');
if (shellArg) {
  const map: Record<string, ShellType> = {
    ps: 'powershell', powershell: 'powershell', cmd: 'cmd', sh: 'bash', bash: 'bash',
  };
  if (map[shellArg.toLowerCase()]) cfg.shell = map[shellArg.toLowerCase()];
}

const themeArg = getFlagValue('--theme');
if (themeArg) cfg.theme = themeArg as ThemeName;

const langArg = getFlagValue('--lang');
if (langArg) cfg.lang = langArg as LangCode;

const styleArg = getFlagValue('--style');
if (styleArg) cfg.thinkingStyle = styleArg as ThinkingStyle;

process.on('SIGINT', () => {
  // Handled by REPL
});

async function main() {
  setLang(cfg.lang);
  setTheme(cfg.theme);

  if (hasFlag('--gui')) {
    launchGui(cfg);
    return;
  }

  const isFirstRun = !existsSync(getConfigFile());
  if (isFirstRun) {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true,
    });
    cfg = await runSetup(rl, cfg);
    rl.close();
  } else {
    saveConfig(cfg);
  }

  await startRepl(cfg);
}

main().catch((err: unknown) => {
  const e = err as Error;
  console.error(`Fatal error: ${e.message ?? err}`);
  process.exit(1);
});
