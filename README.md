# LiteSpeed

An ultra-lightweight Manifest V3 browser extension for Chrome, Edge, and Brave to control video and audio playback speed with minimal memory and CPU overhead.

## Features
- **Any Custom Speed (`0.1x` – `16.0x`)**: Click the extension icon, type any speed directly, or use the **`▲` / `▼`** arrows (and `ArrowUp` / `ArrowDown` keys) to step by `0.1x`.
- **On-Screen Video Hotkeys**:
  - `O`: Toggle LiteSpeed **OFF** / **ON** (shows `OFF` or `ON · <speed>` on screen; avoids conflicts with `W`/`A`/`S`/`D` movement while typing or gaming)
  - `A`: Slow down by `0.1x`
  - `S`: Toggle between normal speed (`1.0x`) and your last used speed (press once for `1.0x`, press again to restore the previous speed)
  - `D`: Speed up by `0.1x`
  - Hotkeys automatically ignore text inputs, search bars, comment boxes, and modifier combos (`Ctrl` / `Alt` / `Cmd` / `Shift`).
- **Live Toolbar Icon Badge**:
  - When **ON**: Shows the current speed directly on the pinned LiteSpeed icon (`1.0` in slate at normal speed, cyan when sped up/slowed down).
  - When **OFF**: Shows `OFF` in red on the pinned LiteSpeed icon and pauses speed enforcement (`1.0x` normal playback) until toggled back **ON**.
- **Persistent & Synchronized**: Remembers your speed and ON/OFF state across videos and tabs, enforces speed across SPA video transitions, and shows a brief fading status pill over the active video (including fullscreen).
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
5. Click the **Extensions (puzzle piece)** icon in the toolbar and **Pin** **LiteSpeed** so the live speed / `OFF` badge stays visible.
6. *(When updating files locally)* Click the **Reload (`↻`)** button on LiteSpeed in `chrome://extensions` so the background service worker loads the latest code.

## How to Use
- **Toggle On/Off anytime**: Press `O` (or click the **ON / OFF** pill in the popup). While OFF, `A`/`S`/`D` do nothing and media plays at normal `1.0x`; pressing `O` again turns LiteSpeed back ON and restores your saved speed.
- **While watching any video/audio**: Press `D` (`+0.1x`), `A` (`-0.1x`), or `S` (jump to `1.0x` normal speed, or press `S` again to jump back to your previous speed).
- **From the toolbar popup**: Click the pinned LiteSpeed icon, type a speed (e.g. `1.25`, `2.5`, `4`) and press `Enter`, click/hold `▲` or `▼`, or click **Normal Speed (1.0x)**.

## Files & Architecture
- `manifest.json` — Manifest V3 config (`storage` permission only, event-driven service worker + `<all_urls>` content script).
- `background.js` — Standalone event-driven service worker (~1.1 KB) that wakes on `storage.onChanged`, `SYNC_BADGE` messages, or browser startup to keep the toolbar icon badge (`OFF` or current speed) updated, and sleeps at `0%` CPU when idle.
- `content.js` — Zero-dependency media event listener + `O`/`A`/`S`/`D` hotkey handler + `contain: strict` Shadow DOM status/speed badge overlay.
- `popup.html`, `popup.js` — Minimal adaptive light/dark popup UI with inlined styles, ON/OFF toggle, speed input, and arrow controls.
- `icons/` — 4-bit indexed palette 16×16, 48×48, and 128×128 PNG extension icons (~1.4 KB total).
