import { exec } from 'node:child_process';
import { existsSync, statSync, readFileSync, readdirSync } from 'node:fs';
import { extname, basename, resolve, relative, join, sep } from 'node:path';
import type { Attachment } from './types.js';

const IMAGE_EXTS: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

const SKIP_DIRS = new Set([
  'node_modules', '.git', 'dist', '.next', '.cache', 'build', 'runtime', '.venv', '__pycache__',
]);

export interface WorkspaceNode {
  name: string;
  path: string;
  isDir: boolean;
  size?: number;
}

export function isInsideWorkspace(workspace: string, targetPath: string): boolean {
  const root = resolve(workspace);
  const target = resolve(targetPath);
  if (root.toLowerCase() === target.toLowerCase()) return true;
  const rel = relative(root, target);
  return Boolean(rel) && !rel.startsWith('..') && !rel.startsWith(sep) && !rel.includes(':');
}

export function listWorkspaceFiles(workspace: string, subPath = ''): WorkspaceNode[] {
  const root = existsSync(workspace) ? resolve(workspace) : process.cwd();
  const target = subPath ? resolve(root, subPath) : root;
  if (!existsSync(target) || !isInsideWorkspace(root, target)) return [];
  try {
    return readdirSync(target, { withFileTypes: true })
      .filter(d => !SKIP_DIRS.has(d.name) && !d.name.startsWith('.git'))
      .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name))
      .slice(0, 80)
      .map(d => {
        const full = join(target, d.name);
        let size: number | undefined;
        if (!d.isDirectory()) {
          try { size = statSync(full).size; } catch { /* ignore */ }
        }
        return {
          name: d.name,
          path: relative(root, full).replace(/\\/g, '/'),
          isDir: d.isDirectory(),
          size,
        };
      });
  } catch {
    return [];
  }
}

export function loadAttachment(inputPath: string, workspace: string): Attachment | null {
  const root = existsSync(workspace) ? resolve(workspace) : process.cwd();
  const fullPath = resolve(root, inputPath);
  if (!isInsideWorkspace(root, fullPath) || !existsSync(fullPath)) {
    return null;
  }

  const stat = statSync(fullPath);
  const name = basename(fullPath);

  if (stat.isDirectory()) {
    const items = readdirSync(fullPath, { withFileTypes: true })
      .filter(d => !SKIP_DIRS.has(d.name))
      .slice(0, 60);
    const tree = items.map(d => (d.isDirectory() ? `${d.name}/` : d.name)).join('\n');
    return {
      type: 'folder',
      path: fullPath,
      name,
      textContent: `[Folder: ${fullPath}]\n${tree}`,
    };
  }

  const ext = extname(fullPath).toLowerCase();
  if (IMAGE_EXTS[ext]) {
    const buf = readFileSync(fullPath);
    return {
      type: 'image',
      path: fullPath,
      name,
      mimeType: IMAGE_EXTS[ext],
      dataBase64: buf.toString('base64'),
    };
  }

  try {
    const text = readFileSync(fullPath, 'utf-8').slice(0, 40000);
    return {
      type: 'file',
      path: fullPath,
      name,
      textContent: `[File: ${fullPath}]\n\`\`\`${ext.slice(1)}\n${text}\n\`\`\``,
    };
  } catch {
    return {
      type: 'file',
      path: fullPath,
      name,
      textContent: `[Binary File: ${name} (${stat.size} bytes)]`,
    };
  }
}

export function pickWorkspaceFolderDialog(initialDir: string): Promise<string | null> {
  return new Promise((res) => {
    if (process.platform !== 'win32') {
      res(null);
      return;
    }
    const safeInit = initialDir.replace(/'/g, "''");
    const ps = `
Add-Type -AssemblyName System.Windows.Forms
$dlg = New-Object System.Windows.Forms.FolderBrowserDialog
$dlg.Description = 'Select allowed working folder for Spectra'
if (Test-Path '${safeInit}') { $dlg.SelectedPath = '${safeInit}' }
if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
  Write-Output $dlg.SelectedPath
}
`;
    const enc = Buffer.from(ps, 'utf16le').toString('base64');
    exec(`powershell -NoProfile -STA -ExecutionPolicy Bypass -EncodedCommand ${enc}`, (err, stdout) => {
      if (err) return res(null);
      const picked = stdout.trim();
      res(picked && existsSync(picked) ? picked : null);
    });
  });
}
