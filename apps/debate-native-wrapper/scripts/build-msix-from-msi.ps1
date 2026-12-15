# build-msix-from-msi.ps1
#
# Builds an unsigned Store-identity MSIX from a Tauri Windows .msi without the
# MSIX Packaging Tool. That tool's PrepareComputer step runs
#   dism /online /add-capability /capabilityname:Msix.PackagingTool.Driver~~~~0.0.1.0
# which hangs / exits -1 on GitHub-hosted Windows Server runners (WU FOD fetch).
#
# Instead: administrative-extract the .msi, stage a full-trust Appx layout,
# write AppxManifest.xml (via msix-from-msi.mjs), pack with makeappx.exe.
#
# Usage (from repo root, elevated not required for MakeAppx):
#   pwsh apps/debate-native-wrapper/scripts/build-msix-from-msi.ps1 `
#     -MsiPath path\to\app.msi `
#     -WrapperDir apps/debate-native-wrapper `
#     -OutMsix path\to\out.msix `
#     -IconSource apps/debate-web/app/favicon-512.png

param(
  [Parameter(Mandatory = $true)][string]$MsiPath,
  [Parameter(Mandatory = $true)][string]$WrapperDir,
  [Parameter(Mandatory = $true)][string]$OutMsix,
  [Parameter(Mandatory = $true)][string]$IconSource,
  [string]$NodeExe = "node"
)

$ErrorActionPreference = "Stop"

function Find-MakeAppx {
  $roots = @(
    "${env:ProgramFiles(x86)}\Windows Kits\10\bin",
    "${env:ProgramFiles}\Windows Kits\10\bin"
  ) | Where-Object { $_ -and (Test-Path $_) }
  foreach ($root in $roots) {
    $ver = Get-ChildItem $root -Directory -ErrorAction SilentlyContinue |
      Where-Object { $_.Name -match '^10\.' } |
      Sort-Object Name -Descending |
      Select-Object -First 1
    if (-not $ver) { continue }
    foreach ($arch in @("x64", "x86")) {
      $candidate = Join-Path $ver.FullName "$arch\makeappx.exe"
      if (Test-Path $candidate) { return $candidate }
    }
  }
  throw "makeappx.exe not found; install the Windows SDK on the runner."
}

function Write-ResizedPng {
  param(
    [Parameter(Mandatory = $true)][string]$SourcePath,
    [Parameter(Mandatory = $true)][string]$DestPath,
    [Parameter(Mandatory = $true)][int]$Width,
    [Parameter(Mandatory = $true)][int]$Height
  )
  Add-Type -AssemblyName System.Drawing
  $src = [System.Drawing.Image]::FromFile((Resolve-Path $SourcePath))
  try {
    $bmp = New-Object System.Drawing.Bitmap $Width, $Height
    try {
      $g = [System.Drawing.Graphics]::FromImage($bmp)
      try {
        $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
        $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $g.Clear([System.Drawing.Color]::Transparent)
        # Letterbox into the target size so wide tiles keep aspect ratio.
        $scale = [Math]::Min($Width / $src.Width, $Height / $src.Height)
        $w = [int][Math]::Round($src.Width * $scale)
        $h = [int][Math]::Round($src.Height * $scale)
        $x = [int](($Width - $w) / 2)
        $y = [int](($Height - $h) / 2)
        $g.DrawImage($src, $x, $y, $w, $h)
      } finally { $g.Dispose() }
      $dir = Split-Path $DestPath -Parent
      if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
      $bmp.Save($DestPath, [System.Drawing.Imaging.ImageFormat]::Png)
    } finally { $bmp.Dispose() }
  } finally { $src.Dispose() }
}

if (-not (Test-Path $MsiPath)) { throw "MSI not found: $MsiPath" }
if (-not (Test-Path $IconSource)) { throw "Icon source not found: $IconSource" }

$WrapperDir = (Resolve-Path $WrapperDir).Path
$MsiPath = (Resolve-Path $MsiPath).Path
$IconSource = (Resolve-Path $IconSource).Path
$helper = Join-Path $WrapperDir "scripts\msix-from-msi.mjs"
if (-not (Test-Path $helper)) { throw "Missing $helper" }

$conf = Get-Content (Join-Path $WrapperDir "src-tauri\tauri.conf.json") -Raw | ConvertFrom-Json
$store = (Get-Content (Join-Path $WrapperDir "store.json") -Raw | ConvertFrom-Json).microsoftStore
$productName = [string]$conf.productName
$version = [string]$conf.version
$description = if ($conf.bundle.shortDescription) { [string]$conf.bundle.shortDescription } else { $productName }

$work = Join-Path $env:RUNNER_TEMP "msix-from-msi-$(Get-Random)"
if (-not $env:RUNNER_TEMP) { $work = Join-Path $env:TEMP "msix-from-msi-$(Get-Random)" }
$extract = Join-Path $work "msi-extract"
$stage = Join-Path $work "msix-stage"
New-Item -ItemType Directory -Force -Path $extract, $stage | Out-Null

try {
  Write-Host "Administrative-extracting MSI to $extract"
  # /a = administrative install (file extract, no product registration).
  $msiArgs = @("/a", "`"$MsiPath`"", "/qn", "TARGETDIR=`"$extract`"")
  $p = Start-Process -FilePath "msiexec.exe" -ArgumentList $msiArgs -Wait -PassThru -NoNewWindow
  if ($p.ExitCode -ne 0) { throw "msiexec /a exited with $($p.ExitCode)." }

  $exeFiles = Get-ChildItem -Path $extract -Filter *.exe -Recurse -File
  if (-not $exeFiles) { throw "No .exe found under MSI extract at $extract." }
  $relList = @($exeFiles | ForEach-Object { $_.FullName.Substring($extract.Length).TrimStart("\", "/") -replace "\\", "/" })
  $relJson = ConvertTo-Json -Compress -InputObject @($relList)

  $pickJs = @"
import { pickMainExecutable } from 'file:///$($helper -replace '\\','/')';
const paths = $relJson;
const picked = pickMainExecutable(paths, $($productName | ConvertTo-Json));
process.stdout.write(picked);
"@
  $pickFile = Join-Path $work "pick-exe.mjs"
  Set-Content -Path $pickFile -Value $pickJs -Encoding utf8
  $relExe = & $NodeExe $pickFile
  if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($relExe)) {
    throw "Failed to pick main executable from MSI extract."
  }
  $relExe = $relExe.Trim() -replace "/", "\"
  $exeFull = Join-Path $extract $relExe
  if (-not (Test-Path $exeFull)) { throw "Picked exe missing: $exeFull" }

  # Stage the directory that contains the main exe (siblings = DLLs / resources).
  $appDir = Split-Path $exeFull -Parent
  Write-Host "Staging app payload from $appDir"
  Copy-Item -Path (Join-Path $appDir "*") -Destination $stage -Recurse -Force

  $exeName = Split-Path $exeFull -Leaf
  $assets = Join-Path $stage "Assets"
  New-Item -ItemType Directory -Force -Path $assets | Out-Null
  $sizes = @{
    "StoreLogo.png"           = @(50, 50)
    "Square44x44Logo.png"     = @(44, 44)
    "Square71x71Logo.png"     = @(71, 71)
    "Square150x150Logo.png"   = @(150, 150)
    "Square310x310Logo.png"   = @(310, 310)
    "Wide310x150Logo.png"     = @(310, 150)
  }
  foreach ($name in $sizes.Keys) {
    $wh = $sizes[$name]
    Write-ResizedPng -SourcePath $IconSource -DestPath (Join-Path $assets $name) -Width $wh[0] -Height $wh[1]
  }

  $manifestJs = @"
import { writeFileSync } from 'node:fs';
import { buildAppxManifest } from 'file:///$($helper -replace '\\','/')';
const xml = buildAppxManifest({
  identityName: $($store.identityName | ConvertTo-Json),
  publisher: $($store.publisher | ConvertTo-Json),
  publisherDisplayName: $($store.publisherDisplayName | ConvertTo-Json),
  displayName: $($productName | ConvertTo-Json),
  description: $($description | ConvertTo-Json),
  version: $($version | ConvertTo-Json),
  executable: $($exeName | ConvertTo-Json),
});
writeFileSync(process.argv[1], xml, 'utf8');
"@
  $manifestScript = Join-Path $work "write-manifest.mjs"
  $manifestPath = Join-Path $stage "AppxManifest.xml"
  Set-Content -Path $manifestScript -Value $manifestJs -Encoding utf8
  & $NodeExe $manifestScript $manifestPath
  if ($LASTEXITCODE -ne 0) { throw "Failed to write AppxManifest.xml." }

  $outDir = Split-Path $OutMsix -Parent
  if ($outDir -and -not (Test-Path $outDir)) {
    New-Item -ItemType Directory -Force -Path $outDir | Out-Null
  }
  if (Test-Path $OutMsix) { Remove-Item -Force $OutMsix }

  $makeappx = Find-MakeAppx
  Write-Host "Packing with $makeappx"
  & $makeappx pack /d $stage /p $OutMsix /o
  if ($LASTEXITCODE -ne 0) { throw "makeappx pack exited with $LASTEXITCODE." }
  if (-not (Test-Path $OutMsix)) { throw "makeappx finished without producing $OutMsix." }

  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $zip = [IO.Compression.ZipFile]::OpenRead((Resolve-Path $OutMsix))
  try {
    $entry = $zip.GetEntry("AppxManifest.xml")
    if (-not $entry) { throw "Packed MSIX has no AppxManifest.xml." }
    $reader = [IO.StreamReader]::new($entry.Open())
    try { [xml]$manifest = $reader.ReadToEnd() } finally { $reader.Dispose() }
  } finally { $zip.Dispose() }

  $identity = $manifest.Package.Identity
  $display = $manifest.Package.Properties.PublisherDisplayName
  if ($identity.Name -ne $store.identityName -or $identity.Publisher -ne $store.publisher -or $display -ne $store.publisherDisplayName) {
    throw "AppxManifest.xml does not match store.json: Name='$($identity.Name)' Publisher='$($identity.Publisher)' PublisherDisplayName='$display'."
  }
  Write-Host "Manifest identity OK: $($identity.Name) / $($identity.Publisher) / $display / $($identity.Version)"
  Write-Host "MSIX: $OutMsix"
} finally {
  if (Test-Path $work) { Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue }
}
