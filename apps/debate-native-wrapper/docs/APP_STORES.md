# Submitting to app stores

This covers what each store needs beyond what `native-wrapper-release.yml` already builds.
The Microsoft Store MSIX submission is automated (below); the rest is not — every store needs an account, credentials only a human on that
account can provision, and (for Apple) manual review — so treat this as a checklist, not a script.

## Microsoft Store (Windows)

Tauri does not build MSIX, so `build-native-app.yml` packs one from the x64 `.msi`. The
`build-msix` job runs [`scripts/build-msix-from-msi.ps1`](../scripts/build-msix-from-msi.ps1):
administrative-extract the MSI (`msiexec /a`), stage a full-trust Appx layout, write
`AppxManifest.xml` from [`scripts/msix-from-msi.mjs`](../scripts/msix-from-msi.mjs) using the
identity in [`store.json`](../store.json), and pack with the Windows SDK `makeappx.exe`. It then
checks the result's `AppxManifest.xml` against that identity:

| `store.json` key | Manifest field |
| --- | --- |
| `identityName` (`QwkSearch.DebateAI`) | `Package/Identity/Name` |
| `publisher` (`CN=C5CBD03F-...`) | `Package/Identity/Publisher` |
| `publisherDisplayName` (`QwkSearch`) | `Package/Properties/PublisherDisplayName` |

We deliberately do **not** use `MsixPackagingTool.exe create-package`. That tool's PrepareComputer
step runs `dism /online /add-capability` for `Msix.PackagingTool.Driver~~~~0.0.1.0` (Features on
Demand). On GitHub-hosted Windows Server runners that DISM call hangs until the tool's timeout and
fails with exit code `-1` (`FODInstallation` → `create-package` exit 1). MakeAppx needs only the
Windows SDK already on `windows-latest`.

`storeId`, `packageFamilyName` and `packageSid` are recorded for reference; `storeDeepLink` and
`webStoreUrl` stay `null` until the product is live. The package version is the app version
(`src-tauri/tauri.conf.json`, prerelease suffix dropped) plus a `.0` revision, as the Store
requires. **Every submission needs a higher version than the last one, so bump `version` in
`profiles/debate-ai.json` and run `bun run configure` before tagging.** The Store also rejects a
leading `0` major version.

The job produces two copies:

- **Unsigned** (artifact `native-wrapper-msix-store`): submitted to the Store by the
  `publish-store` job. The Store re-signs it, so no certificate is involved.
- **Signed** with `PFX_BASE64` (artifact `native-wrapper-msix`): attached to the GitHub Release and
  published to GitHub Packages as the NuGet package `Debate.AI.Msix` (GitHub Packages has no
  MSIX registry; the `.msix` is inside the `.nupkg` under `msix/`). The certificate subject must
  equal `publisher` exactly, so create the `.pfx` with subject `CN=C5CBD03F-FCA6-4656-B5DA-539A1702D683`.
  Without `PFX_BASE64` this copy is skipped; the Store copy is not affected.

### Runner

`build-msix` defaults to `windows-latest` (Windows SDK provides `makeappx.exe` / `signtool.exe`).
Optional: set the repository variable `MSIX_RUNNER_LABELS` to a JSON `runs-on` value for a
self-hosted Windows runner with the Windows SDK, e.g. `["self-hosted","windows","msix"]`.

### Publishing to the Store

`publish-store` runs `msstore reconfigure` then `msstore publish <msix> -id 9N5CGFM6Q9CG` (the
[Microsoft Store Developer CLI](https://learn.microsoft.com/windows/apps/publish/msstore-dev-cli/overview))
on `windows-latest`. It only runs on a `native-wrapper-v*` tag push, or on a manual run with
**Submit to the Microsoft Store** (`publish_store`) ticked; otherwise it is skipped.

The Store product must already exist and have had a first submission completed in Partner Center
(listing, age rating, pricing); the CLI only updates packages after that. One-time setup:

1. In [Partner Center](https://partner.microsoft.com/dashboard) → Account settings → Tenants,
   associate a Microsoft Entra tenant (or create one).
2. In the [Entra admin center](https://entra.microsoft.com) → App registrations, register an app.
3. In Partner Center → Account settings → User management → Microsoft Entra applications, add that
   app with the **Manager** role.
4. Create the secrets below under **Settings → Secrets and variables → Actions** (never commit them).

| GitHub secret | Value | Where |
| --- | --- | --- |
| `AZURE_AD_TENANT_ID` | Directory (tenant) ID | Entra admin center → Overview |
| `AZURE_AD_APPLICATION_CLIENT_ID` | Application (client) ID | Entra admin center → App registrations → the app |
| `AZURE_AD_APPLICATION_SECRET` | Client secret value (shown once) | The app → Certificates & secrets → New client secret |
| `SELLER_ID` | Partner Center publisher/seller ID | Partner Center → Account settings → Organization profile → Identifiers |
| `PFX_BASE64`, `PFX_PASSWORD` | Base64 `.pfx` and its password, for the GitHub copy only | Self-signed or CA certificate with subject `CN=C5CBD03F-FCA6-4656-B5DA-539A1702D683` |

Non-secret values (Store ID, identity, publisher) live in `store.json`. GitHub Packages needs no
extra secret: `publish-msix-package` uses `GITHUB_TOKEN` with `packages: write`.

### Alternative: EXE or MSI listing

Instead of MSIX you can submit the signed `.msi`/`.exe` as an **"EXE or MSI app"** in Partner
Center, which links to your own installer rather than a sandboxed package. That route needs a
Store-specific config overlay that forces the offline WebView2 installer:

```jsonc
// tauri.microsoftstore.conf.json (create this file, merged over tauri.conf.json)
{ "bundle": { "windows": { "webviewInstallMode": { "type": "offlineInstaller" } } } }
```

```bash
npm run tauri build -- --config tauri.microsoftstore.conf.json
```

## Mac App Store

Distinct from notarized-`.dmg` distribution outside the Store (which uses a Developer ID cert and
`notarytool`) — App Store distribution needs a **3rd Party Mac Developer Application** cert, a
**3rd Party Mac Developer Installer** cert, **App Sandbox entitlements**, and upload as a signed
`.pkg`, not a `.dmg`.

1. `src-tauri/Entitlements.plist` (create this; not generated by `configure.mjs`) needs at least:
   ```xml
   <?xml version="1.0" encoding="UTF-8"?>
   <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
   <plist version="1.0">
   <dict>
       <key>com.apple.security.app-sandbox</key><true/>
       <key>com.apple.security.network.client</key><true/>
       <!-- Tauri's webview needs JIT; omitting this is a documented cause of
            crash-on-launch after notarization. -->
       <key>com.apple.security.cs.allow-jit</key><true/>
       <key>com.apple.application-identifier</key><string>$TEAM_ID.com.debate.ai</string>
       <key>com.apple.developer.team-identifier</key><string>$TEAM_ID</string>
   </dict>
   </plist>
   ```
   and reference it from `tauri.conf.json`'s `bundle.macOS.entitlements`.
2. Build, sign, and upload:
   ```bash
   npm run tauri build -- --bundles app --target universal-apple-darwin
   xcrun productbuild --sign "3rd Party Mac Developer Installer: Debate AI (TEAMID)" \
     --component "src-tauri/target/universal-apple-darwin/release/bundle/macos/Debate AI.app" \
     /Applications DebateAI.pkg
   xcrun altool --upload-app --type macos --file DebateAI.pkg \
     --apiKey "$APPLE_API_KEY_ID" --apiIssuer "$APPLE_API_ISSUER"
   ```
   (Apple has been steering uploads toward the newer Transporter CLI / `notarytool`-adjacent
   tooling; verify `altool`'s status against Apple's current documentation before relying on it.)
3. In [App Store Connect](https://appstoreconnect.apple.com), register the app with a Bundle ID
   matching `tauri.conf.json`'s `identifier` exactly, create a **Mac App Store** provisioning
   profile (distinct from a Developer ID profile), and generate an API key (`.p8`) for CI/CLI
   auth.

## iOS App Store

1. Build a signed `.ipa`: `npm run ios:build -- --export-method app-store-connect` (needs a
   distribution certificate + provisioning profile configured in the generated Xcode project
   first — see `docs/MOBILE.md`). Output lands at
   `src-tauri/gen/apple/build/arm64/*.ipa`.
2. Upload the same way as macOS: `xcrun altool --upload-app --type ios --file *.ipa --apiKey ... --apiIssuer ...`,
   or drag it into Xcode Organizer / the Transporter app. It lands in App Store Connect →
   **TestFlight** automatically — internal testers get it immediately, external testers need a
   lightweight Beta App Review first.
3. **Read this before investing in an iOS submission**: Apple's App Store Review Guideline
   **4.2 "Minimum Functionality"** is a real rejection risk for an app that's essentially "load a
   website in a webview" with no native chrome —
   > "Your app should include features, content, and UI that elevate it beyond a repackaged
   > website... Other than catalogs, apps shouldn't primarily be marketing materials,
   > advertisements, web clippings, content aggregators, or a collection of links."
   ([developer.apple.com/app-store/review/guidelines](https://developer.apple.com/app-store/review/guidelines/), §4.2)

   iOS reviewers test submissions manually and are noticeably stricter here than Android or
   desktop review. To materially reduce rejection risk before submitting, this app needs to be
   more than a URL in a box: native navigation chrome (a real tab bar / back gesture, not just
   in-page nav), push notifications wired to APNs, a native offline-state screen instead of a
   blank WebView on connectivity loss — enough that the app doesn't read as "open Safari to this
   URL." This is a product/design decision for whoever owns the app, not a packaging setting —
   flag it before committing engineering time to an iOS submission specifically.

## Google Play Store (Android)

1. **Format**: Google requires the **Android App Bundle** (`.aab`, not a plain `.apk`) for new
   apps — `npm run android:build` produces one; `native-wrapper-release.yml`'s Android job builds
   it in CI.
2. **Play App Signing** is mandatory for new apps on AAB: Google holds the app signing key, you
   keep only an upload key. Enroll during your first release in
   [Play Console](https://play.google.com/console).
3. **Target API level** (current requirements as of this writing):
   - New apps/updates must target **Android 16 (API 36)** by **August 31, 2026** (extension to
     November 1, 2026 available on request in Play Console). `profiles/debate-ai.json`'s
     `android.minSdkVersion: 24` is the *minimum* supported OS, unrelated to the *target* level —
     set the target via `gen/android`'s Gradle config once you run `android:init`.
   - Existing published apps need at least **API 35** to stay visible to users on newer Android
     versions.
   - Build with **NDK r28+** (see `docs/MOBILE.md`) — Play now requires 16KB-page-aligned native
     libraries for new apps/updates targeting recent devices, which NDK ≥28 produces automatically.
4. Submission flow: create the app listing, enable Play App Signing, upload the signed `.aab` to
   an internal/closed testing track first, complete the **Data Safety** form and content-rating
   questionnaire (this app relays Google OAuth data through its login handoff — describe that
   accurately), then promote to production. Play has no equivalent to Apple's 4.2 guideline
   strictly enforced against webview wrappers.

## Flathub, the Snap Store, and the AUR (Linux)

Flatpak and Snap both repackage the Linux `.deb`, and the release workflow builds both and
attaches them to the GitHub Release. Flathub listing is a reviewed pull request to
`flathub/flathub`'s `new-pr` branch, and the app id has to be on a domain or GitHub org we
control (`com.debate.ai` is not); see `FLATPAK.md`. The Snap Store needs a registered name and a
`SNAPCRAFT_STORE_CREDENTIALS` secret, after which every release tag publishes; see `SNAP.md`.

The Arch / AUR package is a first-class Tauri `pacman` bundle (`.tar.gz` + `PKGBUILD` /
`.SRCINFO`, default name `debate-ai-bin`). CI attaches the archive **and** the packaging files
to the GitHub Release; when `AUR_SSH_PRIVATE_KEY` is set it also pushes to
`aur.archlinux.org`. See `AUR.md`.

## GitHub Releases (no store at all)

The default in `native-wrapper-release.yml`: desktop installers attach directly to a GitHub
Release, same distribution model as debate/debate-editor's own Electron app. No review process, no
developer-account fees, works today — the tradeoff is no store discoverability and users see an
"unidentified developer" / SmartScreen warning on first launch unless the signing secrets above
are configured.
