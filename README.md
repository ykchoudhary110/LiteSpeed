# LiteSpeed

An ultra-lightweight Manifest V3 browser extension for Chrome, Edge, and Brave to control video and audio playback speed with minimal memory and CPU overhead.

## Features
- **Any Custom Speed (`0.1x` – `16.0x`)**: Click the extension icon, type any speed directly, or use the **`▲` / `▼`** arrows (and `ArrowUp` / `ArrowDown` keys) to step by `0.1x`.
- **On-Screen Video Hotkeys**:
  - `A`: Slow down by `0.1x`
  - `S`: Reset to normal speed (`1.0x`)
  - `D`: Speed up by `0.1x`
  - Hotkeys automatically ignore text inputs, search bars, comment boxes, and modifier combos (`Ctrl` / `Alt` / `Cmd` / `Shift`).
- **Live Toolbar Icon Badge**: Shows the current speed directly on the pinned LiteSpeed icon (`1.0` in slate at normal speed, cyan when sped up/slowed down).
- **Persistent & Synchronized**: Remembers your speed across videos and tabs, enforces it across SPA video transitions, and shows a brief fading speed pill over the active video (including fullscreen).
- **Minimal Overhead**: No `MutationObserver`, no polling timers, no offscreen Web Audio pipeline, and no external dependencies.

## How to Install & Run (Chrome / Edge / Brave)
1. Clone or download this repository:
   ```bash
   git clone https://github.com/ykchoudhary110/LiteSpeed.git
   ```
   *(Or click **Code → Download ZIP** on GitHub and extract it.)*
2. Open your browser's extensions page:
   - Chrome: `chrome://extensions`
   - Edge: `edge://extensions`
   - Brave: `brave://extensions`
3. Turn on **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the downloaded `LiteSpeed` folder (the folder containing `manifest.json`).
5. Click the **Extensions (puzzle piece)** icon in the toolbar and **Pin** **LiteSpeed** so the live speed badge stays visible.

## How to Use
- **While watching any video/audio**: Press `D` (`+0.1x`), `A` (`-0.1x`), or `S` (`1.0x` normal speed).
- **From the toolbar popup**: Click the pinned LiteSpeed icon, type a speed (e.g. `1.25`, `2.5`, `4`) and press `Enter`, click/hold `▲` or `▼`, or click **Normal Speed (1.0x)**.

## Files & Architecture
- `manifest.json` — Manifest V3 config (`storage` permission only, event-driven service worker + `<all_urls>` content script).
- `background.js` — Tiny event-driven service worker (~1.2 KB) that wakes on `storage.onChanged` / browser startup to update the toolbar icon badge and sleeps when idle.
- `content.js` — Lightweight media event listener + hotkey handler + Shadow DOM video badge overlay.
- `popup.html`, `popup.css`, `popup.js` — Minimal adaptive light/dark popup UI.
- `icons/` — 16×16, 48×48, and 128×128 PNG extension icons.
