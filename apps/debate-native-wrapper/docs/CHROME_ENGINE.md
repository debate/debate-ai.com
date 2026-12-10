# chrome-engine (Ardia) beside Debate AI

Debate AI’s native wrapper stays a Tauri app that loads the Debate AI site. Optionally it can launch **[Ardia](https://github.com/ardia-browser/ardia)** as a **separate process** with its own native window, packaged/aliased locally as **chrome-engine**. The two windows are tiled side by side; they are never merged into one WebView.

## Limits (read first)

| Limit | Detail |
| --- | --- |
| **macOS only** | Ardia’s Linux/Windows GPUI builds are paused upstream. Commands return a clear error on other OSes. |
| **Separate windows** | Ardia owns its Chromium/GPUI event loop. Do not expect a single combined window. |
| **Control opt-in** | Tab/URL control needs Ardia **Settings → Advanced → Command line and automation → Let programs control Ardia**. `cliControl` cannot be forced from `config.json`. |
| **GPL if bundling** | Ardia *as distributed* is **GPL-3.0** (engine patches). Prefer a **user-installed** Ardia. If you redistribute a bundled chrome-engine binary, you must comply with GPL-3.0 (including corresponding source). Debate AI does not claim ownership of Ardia. |

## Preferred setup (user-installed Ardia)

1. Install Ardia: [release DMG](https://github.com/ardia-browser/ardia/releases), or `brew install ardia-browser/tap/ardia`.
2. Optional: `export CHROME_ENGINE_PATH="/Applications/Ardia.app/Contents/MacOS/ardia"`.
3. Run Debate AI (`npm run dev` / a release build). In **Settings**, use **Browser (chrome-engine)** → **Open browser**, or the tray items **Open Browser (chrome-engine)** / **Show Debate AI**.
4. First time control is used, enable **Let programs control Ardia** and allow Debate AI if prompted.

The wrapper resolves binaries in this order:

1. `CHROME_ENGINE_PATH` or `ARDIA_PATH`
2. `/Applications/Chrome Engine.app/Contents/MacOS/chrome-engine` (optional packaging alias)
3. `/Applications/Ardia.app/Contents/MacOS/ardia`
4. `chrome-engine` / `ardia` on `PATH`

Each launch uses an **isolated** profile under the app config dir: `chrome-engine-profile/` (passes `--data-dir`). Fresh profiles seed `tabLayout: "sidebar"` (side tabs).

## Optional: build a local chrome-engine package

On a Mac with Ardia’s build deps (Xcode, Rust, Node 24, pnpm 12):

```bash
cd apps/debate-native-wrapper
npm run build:chrome-engine
# or: CHROME_ENGINE_INSTALL=1 npm run build:chrome-engine
```

`scripts/build-chrome-engine.sh` clones upstream Ardia, runs `scripts/build-gpui-macos.sh`, copies `Ardia.app` to `vendor/chrome-engine/Chrome Engine.app`, and adds a `chrome-engine` wrapper script that `exec`s `ardia`. That is a **packaging rename only** — the product remains Ardia under GPL-3.0.

## How launch + tiling + view switch work

### Launch

Tauri commands `launch_chrome_engine` / `launch_ardia` (also used by the settings/tray UI):

1. Resolve the binary and isolated `--data-dir`.
2. Spawn via **tauri-plugin-shell** (`shell:allow-spawn` scopes for `ardia`, `chrome-engine`, and the `/Applications/…` paths), with `std::process::Command` fallback.
3. Pass `--open-url <site>` and `--no-onboarding`.
4. When control is reachable, set `tabLayout` to `sidebar`.
5. Tile windows (default).

### Tiling

`chrome_engine_tile_windows`:

1. Reads the Debate AI window’s monitor, splits the work area in half (small gap).
2. Positions/sizes the **Tauri** window on the left (`set_size` / `set_position`).
3. Positions the **Ardia** window on the right via control-socket `windows.setFrame` (bottom-left coordinates) or AppleScript/`System Events` fallback.

### View switch

| View | Command / UI | Effect |
| --- | --- | --- |
| Browser | `chrome_engine_switch_view({ view: "browser" })` | Launch if needed, tile, focus Ardia/chrome-engine |
| Debate AI site | `chrome_engine_switch_view({ view: "site" })` | Focus Tauri main window and navigate to the profile URL |

Also: `chrome_engine_open_url`, `chrome_engine_call` (raw Ardia method), `chrome_engine_status`.

### Control surface

After control is on, the wrapper talks to `ArdiaControl.sock` in the isolated data dir (newline-delimited JSON), or runs `ardia call … --data-dir … --json` when the CLI is on `PATH`.

## Profile flag

In `profiles/*.json`:

```json
"chromeEngine": {
  "enabled": true,
  "defaultUrl": "https://debate-ai.com",
  "sideTabs": true,
  "tileOnLaunch": true
}
```

`scripts/configure.mjs` writes `CHROME_ENGINE_*` into `generated_scheme.rs` and `__WRAPPER_CHROME_ENGINE__` into `dist/splash-config.js`. Leave `enabled` false (or omit the block) for profiles that should not offer the companion browser.

## ACL

- App permission: `permissions/allow-chrome-engine.toml`
- Capability: `allow-chrome-engine` on **local** `capabilities/default.json` only (settings/tray). Not granted to remote site origins.
- Shell: `shell:allow-spawn` scopes listed in `capabilities/default.json` (used only when the resolved binary matches that scope’s `cmd`, so `CHROME_ENGINE_PATH` wins)
