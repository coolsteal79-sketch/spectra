// ─── Spectra — Command Executor (PowerShell, CMD, Bash + Live Streaming) ───────
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { th, c } from './ui.js';
import { t } from './i18n.js';
let currentProcess = null;
const DANGEROUS_PATTERNS = [
    /\brm\s+(-[a-z]*r[a-z]*f|--recursive)\b/i,
    /\brmdir\s+\/s\b/i,
    /\bdel\s+[^\n]*\/[sqf]/i,
    /\bRemove-Item\b[^\n]*-Recurse/i,
    /\bformat\s+[a-z]:/i,
    /\bdiskpart\b/i,
    /\breg\s+delete\b/i,
    /\b(shutdown|Restart-Computer|Stop-Computer)\b/i,
    /:\(\)\s*\{\s*:\|:\s*&\s*\}\s*;:/,
    />\s*\/dev\/sd[a-z]/i,
];
export function isDangerousCommand(command) {
    return DANGEROUS_PATTERNS.some(re => re.test(command));
}
export function stopExecution() {
    if (currentProcess && !currentProcess.killed) {
        currentProcess.kill('SIGTERM');
        setTimeout(() => {
            if (currentProcess && !currentProcess.killed) {
                currentProcess.kill('SIGKILL');
            }
        }, 1500);
        return true;
    }
    return false;
}
export function runCommand(command, shell, workspace, opts = {}) {
    const { signal, timeoutSec = 120, silent = false, onStdout, onStderr } = opts;
    return new Promise((resolve) => {
        const startTime = Date.now();
        const cwd = existsSync(workspace) ? workspace : process.cwd();
        let shellBin;
        let shellArgs;
        if (shell === 'cmd') {
            shellBin = 'cmd.exe';
            shellArgs = ['/c', `chcp 65001 >nul & ${command}`];
        }
        else if (shell === 'bash') {
            if (process.platform === 'win32') {
                const gitBash = 'C:\\Program Files\\Git\\bin\\bash.exe';
                shellBin = existsSync(gitBash) ? gitBash : 'bash.exe';
            }
            else {
                shellBin = '/bin/bash';
            }
            shellArgs = ['-c', command];
        }
        else {
            shellBin = 'powershell.exe';
            const encoded = Buffer.from(`$ProgressPreference = 'SilentlyContinue'; [Console]::OutputEncoding = [System.Text.Encoding]::UTF8; Set-Location -LiteralPath '${cwd.replace(/'/g, "''")}'; ${command}`, 'utf16le').toString('base64');
            shellArgs = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded];
        }
        const child = spawn(shellBin, shellArgs, {
            cwd,
            env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
            stdio: ['pipe', 'pipe', 'pipe'],
            windowsHide: true,
        });
        currentProcess = child;
        let stdout = '';
        let stderr = '';
        let killed = false;
        const MAX_CAPTURE = 200_000;
        const timer = timeoutSec > 0
            ? setTimeout(() => {
                if (!child.killed) {
                    killed = true;
                    stderr += `\n[Timed out after ${timeoutSec}s]`;
                    child.kill('SIGTERM');
                    setTimeout(() => {
                        if (!child.killed)
                            child.kill('SIGKILL');
                    }, 1500);
                }
            }, timeoutSec * 1000)
            : null;
        child.stdout?.on('data', (chunk) => {
            const text = chunk.toString('utf-8');
            if (stdout.length < MAX_CAPTURE)
                stdout += text;
            onStdout?.(text);
            if (!silent)
                process.stdout.write(text);
        });
        child.stderr?.on('data', (chunk) => {
            const text = chunk.toString('utf-8');
            if (stderr.length < MAX_CAPTURE)
                stderr += text;
            onStderr?.(text);
            if (!silent)
                process.stderr.write(c.red(text));
        });
        const onAbort = () => {
            killed = true;
            child.kill('SIGTERM');
            setTimeout(() => {
                if (!child.killed)
                    child.kill('SIGKILL');
            }, 1500);
        };
        signal?.addEventListener('abort', onAbort, { once: true });
        const cleanup = () => {
            if (timer)
                clearTimeout(timer);
            currentProcess = null;
            signal?.removeEventListener('abort', onAbort);
        };
        child.on('close', (code) => {
            cleanup();
            resolve({
                stdout,
                stderr,
                exitCode: code ?? 1,
                killed,
                durationMs: Date.now() - startTime,
            });
        });
        child.on('error', (err) => {
            cleanup();
            resolve({
                stdout,
                stderr: `${stderr}\n${err.message}`.trim(),
                exitCode: 1,
                killed: false,
                durationMs: Date.now() - startTime,
            });
        });
    });
}
export function formatResult(result) {
    const lines = [];
    if (result.killed)
        lines.push(th('warning', t('exec_stopped')));
    lines.push(result.exitCode === 0
        ? th('success', t('exec_done', String(result.exitCode), String(result.durationMs)))
        : th('error', t('exec_done', String(result.exitCode), String(result.durationMs))));
    return lines.join('\n');
}
export function resultToContext(result, command, shell) {
    let ctx = `Command (${shell}): ${command}\n`;
    const out = result.stdout.trim();
    const err = result.stderr.trim();
    if (out)
        ctx += `STDOUT:\n${out.length > 12000 ? out.slice(0, 12000) + '\n... [truncated]' : out}\n`;
    if (err)
        ctx += `STDERR:\n${err.length > 4000 ? err.slice(0, 4000) + '\n... [truncated]' : err}\n`;
    ctx += `EXIT CODE: ${result.exitCode}`;
    if (result.killed)
        ctx += ' (killed/timed out)';
    return ctx;
}
//# sourceMappingURL=executor.js.map