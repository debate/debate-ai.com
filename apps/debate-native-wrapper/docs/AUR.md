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

`.github/workflows/build-native-app.yml` (Linux desktop job):

1. Builds every Linux target (`deb`, `rpm`, `appimage`, **`pacman`**) via
   `tauri-apps/tauri-action` and `@tauri-apps/cli` 2.13+.
2. Uploads `bundle/pacman/*.{tar.gz,PKGBUILD,.SRCINFO}` as the
   `native-wrapper-linux-pacman` workflow artifact.
3. Attaches the `.tar.gz` to the draft GitHub Release; normalize renames it to
   `debate-ai-<version>-linux-x64.tar.gz`. Publish verification requires that
   asset.

There is **no** automated push to `aur.archlinux.org` — that needs an AUR
account and SSH deploy key, which this repo does not configure. Publish by hand
(below).

## Publishing to the AUR (manual)

One-time setup (not done by CI):

1. Create an account at <https://aur.archlinux.org> and add an SSH key.
2. `git clone ssh://aur@aur.archlinux.org/debate-ai-bin.git`
3. After each `native-wrapper-v*` release is published:

```bash
# From the release assets / native-wrapper-linux-pacman artifact:
cp PKGBUILD .SRCINFO /path/to/debate-ai-bin/
cd /path/to/debate-ai-bin

# Point source at the normalized GitHub asset (checksum already matches the
# bytes attached to the release — rename does not change content):
#   source_x86_64=("debate-ai-${_pkgver}-linux-x64.tar.gz::https://github.com/debate/debate-ai.com/releases/download/native-wrapper-v${_pkgver}/debate-ai-${_pkgver}-linux-x64.tar.gz")
# Then refresh .SRCINFO if you edited PKGBUILD:
makepkg --printsrcinfo > .SRCINFO

makepkg -si          # smoke-test install
git add PKGBUILD .SRCINFO
git commit -m "debate-ai-bin <version>"
git push
```

Do not publish from an Arch rolling host as a glibc baseline for other formats;
the pacman artifact is still linked against the Ubuntu runner's libraries, and
AUR users rebuild/pack only the shipped binary tree via `makepkg`.

## Related

- `docs/PLATFORMS.md` — per-distro build deps and bundle formats
- `docs/FLATPAK.md` / `docs/SNAP.md` — other Linux store paths (repackage the `.deb`)
- `docs/APP_STORES.md` — store checklist including AUR
