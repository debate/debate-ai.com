# Arch Linux / AUR (pacman)

Tauri CLI **2.13+** (bundler **2.11+**) ships a built-in `pacman` bundle target. On
Linux, `bundle.targets: "all"` already includes it, so `bun run build:desktop`
writes a `.tar.gz` under `src-tauri/target/release/bundle/pacman/` together with a
`PKGBUILD` and `.SRCINFO` ready for the [Arch User Repository](https://aur.archlinux.org/).

The default package name is `<kebab-product-name>-bin` (for Debate AI:
`debate-ai-bin`). Runtime depends in `tauri.conf.json` match the official Tauri
AUR list (`cairo`, `desktop-file-utils`, `gdk-pixbuf2`, `glib2`, `gtk3`,
`hicolor-icon-theme`, `libsoup`, `pango`, `webkit2gtk-4.1`); see
<https://v2.tauri.app/distribute/aur/>.

## Build locally

```bash
cd apps/debate-native-wrapper
bun install --ignore-scripts
bun run build:desktop -- --bundles pacman
# → src-tauri/target/release/bundle/pacman/
#    Debate.AI_<version>_x86_64.tar.gz
#    PKGBUILD
#    .SRCINFO
```

`makepkg` on Arch (or in a container) installs from that tree once `source=` in
the PKGBUILD points at a downloadable archive (local file name by default).

## In the release workflow

`.github/workflows/build-native-app.yml` (Linux desktop job + publish):

1. Builds every Linux target (`deb`, `rpm`, `appimage`, **`pacman`**) via
   `tauri-apps/tauri-action` and `@tauri-apps/cli` 2.13+.
2. Uploads `bundle/pacman/*.{tar.gz,PKGBUILD,.SRCINFO}` as the
   `native-wrapper-linux-pacman` workflow artifact.
3. Runs `scripts/prepare-pacman-release-assets.ts` and **attaches all three**
   (`*.tar.gz`, `PKGBUILD`, `.SRCINFO`) to the draft GitHub Release.
   `tauri-action` does not collect the pacman target yet, so this step is
   required. `bundle.linux.pacman.source` in `tauri.conf.json` already points
   at the normalized archive URL
   (`debate-ai-${_pkgver}-linux-x64.tar.gz` on the `native-wrapper-v*` tag).
4. Normalize renames the archive to `debate-ai-<version>-linux-x64.tar.gz`
   (bytes unchanged — sha512 in the PKGBUILD still matches). Publish
   verification requires the archive **and** `PKGBUILD` / `.SRCINFO`.
5. Optional `publish-aur` job: when the `AUR_SSH_PRIVATE_KEY` repo secret is
   set, clones `ssh://aur@aur.archlinux.org/debate-ai-bin.git` (override with
   the `AUR_PACKAGE_NAME` repo variable), copies the release’s `PKGBUILD` +
   `.SRCINFO`, and pushes. Without the secret the job skips; packaging still
   ships on the GitHub Release.

## Publishing to the AUR (manual fallback)

One-time setup when `AUR_SSH_PRIVATE_KEY` is not configured:

1. Create an account at <https://aur.archlinux.org> and add an SSH key.
2. `git clone ssh://aur@aur.archlinux.org/debate-ai-bin.git`
3. After each `native-wrapper-v*` release is published:

```bash
# From the release assets (or the native-wrapper-linux-pacman artifact):
gh release download native-wrapper-v<version> -R debate/debate-ai.com \
  --pattern PKGBUILD --dir /path/to/debate-ai-bin
gh release download native-wrapper-v<version> -R debate/debate-ai.com \
  --pattern .SRCINFO --dir /path/to/debate-ai-bin
cd /path/to/debate-ai-bin

makepkg -si          # smoke-test install
git add PKGBUILD .SRCINFO
git commit -m "debate-ai-bin <version>"
git push
```

The release PKGBUILD’s `source_x86_64` already uses the normalized GitHub
asset URL; do not rewrite it unless you change the archive name.

Do not publish from an Arch rolling host as a glibc baseline for other formats;
the pacman artifact is still linked against the Ubuntu runner's libraries, and
AUR users rebuild/pack only the shipped binary tree via `makepkg`.

## Related

- `docs/PLATFORMS.md` — per-distro build deps and bundle formats
- `docs/FLATPAK.md` / `docs/SNAP.md` — other Linux store paths (repackage the `.deb`)
- `docs/APP_STORES.md` — store checklist including AUR
