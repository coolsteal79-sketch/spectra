import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
export function getAppRoot() {
    // Check CJS bundle / SEA executable directory first, then entry script parent
    const candidates = [
        dirname(process.execPath),
        process.argv[1] ? resolve(dirname(process.argv[1]), '..') : '',
        process.cwd(),
    ].filter(Boolean);
    for (const dir of candidates) {
        if (existsSync(join(dir, 'assets', 'gui.html'))) {
            return dir;
        }
    }
    return candidates[0] || process.cwd();
}
//# sourceMappingURL=paths.js.map