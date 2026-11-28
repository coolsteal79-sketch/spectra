# Spectra v3.1 -- Terminal & Studio Workspace

Spectra provides a terminal command runner, Studio web interface, working-folder boundary control, Spectra ID account linking, and a 2-strike Windows Guard lock.

## Install

Windows (PowerShell — works with or without Node.js):
```powershell
irm https://coolsteal79-sketch.github.io/spectra/install.ps1 | iex
```

Standalone executable (`Spectra.exe`, requires no Node.js) is available on the [Releases page](https://github.com/coolsteal79-sketch/spectra/releases/latest).

Linux / macOS:
```bash
curl -fsSL https://coolsteal79-sketch.github.io/spectra/install.sh | bash
```

## Build from Source

```bash
git clone https://github.com/coolsteal79-sketch/spectra.git
cd spectra
npm install
npm run build
node dist/index.js
```

## License

MIT — see [LICENSE](LICENSE).
