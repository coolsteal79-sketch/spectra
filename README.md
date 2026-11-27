# Spectra v3.0 — Solar Obsidian Edition

> **Next-Gen Terminal & Studio AI Coding Engine**

Spectra combines an interactive ANSI-highlighted CLI REPL, an SSE-streaming Studio web GUI, a multi-shell executor (`PowerShell`, `CMD`, `Bash`), 20 full languages, 10 color palettes, 35+ working settings, and a synchronized **2-Strike Windows Guard** lock system.

---

## ✨ Highlights

- **Live AI Thinking HUD (CLI + Studio)**: Watch real-time reasoning tokens (`<thinking>` / `reasoning_content`), active execution phases, plan checklists, token throughput (`tok/s`), and live shell output across **4 selectable visualization styles** (`prism_hud`, `neural_stream`, `cyber_matrix`, `minimal_zen`).
- **2-Strike Windows Guard**: Automatically detects profanity, unprovoked AI abuse, and attempts to coerce the AI into swearing. After **2 strikes**, both CLI and Studio GUI lock persistently using a shared Windows root lock file (`C:\SpectraGuard\spectra.lock` / `C:\ProgramData\Spectra\spectra.lock`).
- **10 Curated Palettes**: Solar Obsidian (default), Crimson Eclipse, Aurora Emerald, Velvet Indigo, Cyber Amber, Nordic Frost, Tokyo Night, Monokai Pro, Sakura Dark, Matrix Phosphor.
- **20 Languages**: English, Русский, Українська, Español, Deutsch, Français, Italiano, Português, Polski, 中文, 日本語, 한국어, العربية (RTL), हिन्दी, Türkçe, Nederlands, Čeština, Tiếng Việt, Bahasa Indonesia, Svenska.
- **35+ Real Settings**: Temperature, Top-P, Max Tokens, Context Window budget, Response Style, Reasoning Effort, Retries, Dangerous Command Safety, Sound Effects, and more.

---

## 📦 Installation (Downloads Full Program from Website)

### Windows (PowerShell)
```powershell
irm https://coolsteal79-sketch.github.io/spectra/install.ps1 | iex
```
Or download `Spectra-Setup.cmd` or `spectra-full.zip` directly from the website.

### Linux / macOS
```bash
curl -fsSL https://coolsteal79-sketch.github.io/spectra/install.sh | bash
```

### From Source
```bash
git clone https://github.com/coolsteal79-sketch/spectra.git
cd spectra
npm install
npm run build
node dist/index.js
```

---

## 🕹️ Commands

| Command | Description |
|---|---|
| `spectra` | Launch interactive CLI REPL |
| `spectra --gui` | Launch Spectra Studio GUI |
| `/settings` | Open 35+ settings hub |
| `/style` | Switch live thinking HUD style |
| `/theme` | Switch among 10 color themes |
| `/lang` | Switch among 20 languages |
| `/mode` | Toggle `visibility` / `turbo` / `dry-run` |
| `/status` | Inspect runtime, Guard lock & API status |
| `/export` | Export active chat to Markdown |
| `/gui` | Open Studio UI |

---

## 📄 License

MIT License — see [LICENSE](LICENSE).
