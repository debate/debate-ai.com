#!/usr/bin/env bash
# Pull / update the git submodules listed in .gitmodules so new upstream
# commits on each tracked branch can be incorporated into debate-ai.com.
#
# Submodules (see .gitmodules):
#   packages/rankings/debate-rankings-sync-data   → shreerammodi/debate-rankings (main)
#   packages/research/debate-editor-cardmirror    → debate/debate-editor (main)
#   packages/tournaments/debate-tournaments-tabroom  → debate/debate-tournaments (main)
#
# Usage (from the repo root):
#
#   bun run up
#   # or:
#   bash .github/scripts/update-submodules.sh
#
#   bash .github/scripts/update-submodules.sh --init
#       First-time / empty-checkout: init + fetch tracked branch tips.
#
#   bash .github/scripts/update-submodules.sh --path packages/research/debate-editor-cardmirror
#       Update only one submodule (repeatable).
#
# What this does:
#   1. `git submodule sync --recursive` — refresh URLs from .gitmodules
#   2. `git submodule update --init --remote --recursive` for the selected
#      paths — check out each submodule's remote branch tip (the `branch =`
#      in .gitmodules). After a successful run the parent repo shows dirty
#      gitlinks; commit those when you intend to bump the pins.
#
# What this does NOT do:
#   - It does not re-vendor CardMirror into packages/research/debate-editor/src
#     (run packages/research/debate-editor `bun run sync-upstream -- --rebase`).
#   - It does not re-vendor Tabroom into packages/tournaments/debate-tabroom/src
#     (run packages/tournaments/debate-tournaments `bun run sync-upstream -- --latest`
#     / `--ref`, optionally with `--source ../debate-tournaments-tabroom`).
#   - Rankings CSVs under debate-rankings-sync-data are used as-is by
#     packages/rankings/debate-rankings; no extra sync step after a bump.
#
# CI / Workers Builds only require debate-rankings-sync-data for a working
# typecheck. The editor and Tabroom trees stay vendored in-repo; these two
# extra submodules are for local upstream pulls, not runtime imports.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

INIT=0
PATHS=()

while [[ $# -gt 0 ]]; do
  case "$1" in
    --init)
      INIT=1
      shift
      ;;
    --path)
      if [[ $# -lt 2 ]]; then
        echo "update-submodules.sh: --path requires a submodule path" >&2
        exit 2
      fi
      PATHS+=("$2")
      shift 2
      ;;
    -h|--help)
      sed -n '2,40p' "$0" | sed 's/^# \?//'
      exit 0
      ;;
    *)
      echo "update-submodules.sh: unknown argument: $1" >&2
      echo "Try --help." >&2
      exit 2
      ;;
  esac
done

if [[ ${#PATHS[@]} -eq 0 ]]; then
  PATHS=(
    packages/rankings/debate-rankings-sync-data
    packages/research/debate-editor-cardmirror
    packages/tournaments/debate-tournaments-tabroom
  )
fi

echo "[update-submodules] syncing URLs from .gitmodules"
git submodule sync --recursive -- "${PATHS[@]}"

if [[ "$INIT" -eq 1 ]]; then
  echo "[update-submodules] init + remote update: ${PATHS[*]}"
  git submodule update --init --remote --recursive -- "${PATHS[@]}"
else
  echo "[update-submodules] remote update: ${PATHS[*]}"
  # --init is safe when a path is empty; keeps one command for day-to-day use.
  git submodule update --init --remote --recursive -- "${PATHS[@]}"
fi

echo "[update-submodules] done. Current pins:"
git submodule status -- "${PATHS[@]}"
echo "[update-submodules] Commit updated gitlinks in the parent repo if you want to bump pins."
