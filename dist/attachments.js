// ─── Spectra — Multimodal Attachments & Workspace Tree ────────────────────────
import { existsSync, statSync, readFileSync, readdirSync } from 'node:fs';
import { extname, basename, resolve, relative, join } from 'node:path';
const IMAGE_EXTS = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
};
const VIDEO_EXTS = {
    '.mp4': 'video/mp4',
    '.mov': 'video/quicktime',
    '.webm': 'video/webm',
    '.avi': 'video/x-msvideo',
    '.mkv': 'video/x-matroska',
};
const SKIP_DIRS = new Set([
    'node_modules', '.git', 'dist', '.next', '.cache', 'build', 'runtime', '.venv', '__pycache__',
]);
export function listWorkspaceFiles(workspace, subPath = '') {
    const root = existsSync(workspace) ? workspace : process.cwd();
    const target = subPath ? resolve(root, subPath) : root;
    if (!existsSync(target))
        return [];
    try {
        return readdirSync(target, { withFileTypes: true })
            .filter(d => !SKIP_DIRS.has(d.name) && !d.name.startsWith('.git'))
            .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name))
            .slice(0, 80)
            .map(d => {
            const full = join(target, d.name);
            let size;
            if (!d.isDirectory()) {
                try {
                    size = statSync(full).size;
                }
                catch { /* ignore */ }
            }
            return {
                name: d.name,
                path: relative(root, full).replace(/\\/g, '/'),
                isDir: d.isDirectory(),
                size,
            };
        });
    }
    catch {
        return [];
    }
}
export function loadAttachment(inputPath, workspace) {
    const fullPath = existsSync(inputPath) ? resolve(inputPath) : resolve(workspace, inputPath);
    if (!existsSync(fullPath))
        return null;
    const stat = statSync(fullPath);
    const name = basename(fullPath);
    if (stat.isDirectory()) {
        const items = readdirSync(fullPath, { withFileTypes: true })
            .filter(d => !SKIP_DIRS.has(d.name))
            .slice(0, 60);
        const tree = items.map(d => (d.isDirectory() ? `📁 ${d.name}/` : `📄 ${d.name}`)).join('\n');
        return {
            type: 'folder',
            path: fullPath,
            name,
            textContent: `[Attached Folder: ${fullPath}]\nContents:\n${tree}`,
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
    if (VIDEO_EXTS[ext]) {
        const sizeMB = (stat.size / (1024 * 1024)).toFixed(2);
        const att = {
            type: 'video',
            path: fullPath,
            name,
            mimeType: VIDEO_EXTS[ext],
            textContent: `[Attached Video: ${name} (${sizeMB} MB, ${VIDEO_EXTS[ext]}) at ${fullPath}]`,
        };
        if (stat.size <= 10 * 1024 * 1024) {
            att.dataBase64 = readFileSync(fullPath).toString('base64');
        }
        return att;
    }
    try {
        const text = readFileSync(fullPath, 'utf-8').slice(0, 40000);
        return {
            type: 'file',
            path: fullPath,
            name,
            textContent: `[Attached File: ${fullPath}]\n\`\`\`${ext.slice(1)}\n${text}\n\`\`\``,
        };
    }
    catch {
        return {
            type: 'file',
            path: fullPath,
            name,
            textContent: `[Attached Binary File: ${name} (${stat.size} bytes) at ${fullPath}]`,
        };
    }
}
//# sourceMappingURL=attachments.js.map