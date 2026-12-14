/**
 * msix-from-msi.mjs
 *
 * Pure helpers for building a Store-ready MSIX from a Tauri Windows .msi
 * without the MSIX Packaging Tool (and its Features-on-Demand driver / DISM
 * step, which hangs on GitHub-hosted Windows Server runners).
 *
 * The release workflow's PowerShell driver extracts the .msi, stages files,
 * writes AppxManifest.xml via buildAppxManifest(), packs with makeappx.exe,
 * and checks Identity against store.json — same contract as before.
 */

/** Asset filenames referenced from AppxManifest VisualElements / Logo. */
export const MSIX_ASSET_FILES = [
  "StoreLogo.png",
  "Square44x44Logo.png",
  "Square71x71Logo.png",
  "Square150x150Logo.png",
  "Square310x310Logo.png",
  "Wide310x150Logo.png",
];

/** Pixel sizes for each MSIX asset (width x height). */
export const MSIX_ASSET_SIZES = {
  "StoreLogo.png": [50, 50],
  "Square44x44Logo.png": [44, 44],
  "Square71x71Logo.png": [71, 71],
  "Square150x150Logo.png": [150, 150],
  "Square310x310Logo.png": [310, 310],
  "Wide310x150Logo.png": [310, 150],
};

/**
 * @param {string} version tauri.conf.json version (prerelease suffix ok)
 * @returns {string} four-part MSIX Identity.Version
 */
export function msixVersionFromAppVersion(version) {
  const base = String(version).split(/[-+]/)[0];
  if (!/^\d+\.\d+\.\d+$/.test(base)) {
    throw new Error(`Cannot make an MSIX version from '${version}'.`);
  }
  return `${base}.0`;
}

/**
 * Escape text for XML attribute values.
 * @param {string} value
 */
export function escapeXmlAttr(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Build AppxManifest.xml for a full-trust desktop (Win32) package.
 *
 * @param {object} opts
 * @param {string} opts.identityName store.json microsoftStore.identityName
 * @param {string} opts.publisher store.json microsoftStore.publisher (CN=…)
 * @param {string} opts.publisherDisplayName
 * @param {string} opts.displayName product / package display name
 * @param {string} opts.description short description
 * @param {string} opts.version app version (major.minor.patch[+…])
 * @param {string} opts.executable file name of the staged .exe (may contain spaces)
 * @param {string} [opts.processorArchitecture='x64']
 * @param {string} [opts.minVersion='10.0.17763.0']
 * @param {string} [opts.maxVersionTested='10.0.26100.0']
 */
export function buildAppxManifest(opts) {
  const {
    identityName,
    publisher,
    publisherDisplayName,
    displayName,
    description,
    version,
    executable,
    processorArchitecture = "x64",
    minVersion = "10.0.17763.0",
    maxVersionTested = "10.0.26100.0",
  } = opts;

  for (const key of [
    "identityName",
    "publisher",
    "publisherDisplayName",
    "displayName",
    "description",
    "version",
    "executable",
  ]) {
    if (!opts[key] || !String(opts[key]).trim()) {
      throw new Error(`buildAppxManifest: missing ${key}`);
    }
  }

  const msixVersion = msixVersionFromAppVersion(version);
  const e = escapeXmlAttr;

  return `<?xml version="1.0" encoding="utf-8"?>
<Package
  xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
  xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
  xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
  IgnorableNamespaces="uap rescap">
  <Identity
    Name="${e(identityName)}"
    Publisher="${e(publisher)}"
    Version="${e(msixVersion)}"
    ProcessorArchitecture="${e(processorArchitecture)}" />
  <Properties>
    <DisplayName>${e(displayName)}</DisplayName>
    <PublisherDisplayName>${e(publisherDisplayName)}</PublisherDisplayName>
    <Description>${e(description)}</Description>
    <Logo>Assets\\StoreLogo.png</Logo>
  </Properties>
  <Resources>
    <Resource Language="en-us" />
  </Resources>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="${e(minVersion)}" MaxVersionTested="${e(maxVersionTested)}" />
  </Dependencies>
  <Capabilities>
    <rescap:Capability Name="runFullTrust" />
  </Capabilities>
  <Applications>
    <Application Id="App" Executable="${e(executable)}" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements
        DisplayName="${e(displayName)}"
        Description="${e(description)}"
        BackgroundColor="transparent"
        Square150x150Logo="Assets\\Square150x150Logo.png"
        Square44x44Logo="Assets\\Square44x44Logo.png">
        <uap:DefaultTile
          Wide310x150Logo="Assets\\Wide310x150Logo.png"
          Square71x71Logo="Assets\\Square71x71Logo.png"
          Square310x310Logo="Assets\\Square310x310Logo.png" />
      </uap:VisualElements>
    </Application>
  </Applications>
</Package>
`;
}

/**
 * Pick the main app .exe under an MSI administrative extract tree.
 * Prefers an exact product-name match, then the deepest .exe that is not
 * an uninstaller / helper.
 *
 * @param {string[]} relativeExePaths paths relative to the extract root, using `/`
 * @param {string} productName e.g. "Debate AI"
 * @returns {string} relative path with `/` separators
 */
export function pickMainExecutable(relativeExePaths, productName) {
  const paths = relativeExePaths.map((p) => p.replace(/\\/g, "/"));
  if (paths.length === 0) {
    throw new Error("No .exe files found in the MSI extract.");
  }

  const wanted = `${productName}.exe`.toLowerCase();
  const exact = paths.find((p) => p.split("/").pop()?.toLowerCase() === wanted);
  if (exact) return exact;

  const scored = paths
    .filter((p) => {
      const base = p.split("/").pop()?.toLowerCase() ?? "";
      return !/uninstall|setup|msiexec|vcredist|webview2/i.test(base);
    })
    .sort((a, b) => b.split("/").length - a.split("/").length || a.localeCompare(b));

  if (scored.length === 0) {
    throw new Error(`No app .exe matching '${productName}' under the MSI extract.`);
  }
  return scored[0];
}
