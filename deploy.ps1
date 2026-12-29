param(
  [string]$OdeDir = 'E:\ODE',
  [string]$AsarPath = (Join-Path $PSScriptRoot 'dist\app.asar'),
  [string]$BackupPath = (Join-Path $PSScriptRoot 'backup\app.asar.original'),
  [switch]$CloseRunning,
  [switch]$Restart,
  [switch]$NoShortcut,
  [switch]$Restore
)

$ErrorActionPreference = 'Stop'

function Get-AsarProductName([string]$ArchivePath) {
  $fs = [System.IO.File]::Open($ArchivePath, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
  $br = New-Object System.IO.BinaryReader($fs)
  try {
    $prefix = $br.ReadBytes(8)
    if ($prefix.Length -lt 8 -or [BitConverter]::ToUInt32($prefix, 0) -ne 4) { throw 'Unsupported ASAR header' }
    $headerSize = [BitConverter]::ToUInt32($prefix, 4)
    $header = $br.ReadBytes([int]$headerSize)
    if ($header.Length -lt $headerSize) { throw 'Truncated ASAR header' }
    $jsonLength = [BitConverter]::ToInt32($header, 4)
    $json = [System.Text.Encoding]::UTF8.GetString($header, 8, $jsonLength)
    $root = $json | ConvertFrom-Json
    $prop = $root.files.PSObject.Properties['package.json']
    if (-not $prop) { throw 'ASAR has no package.json' }
    $entry = $prop.Value
    if ($entry.unpacked) { throw 'package.json is unpacked; cannot inspect its productName' }
    $base = 8 + [int64]$headerSize
    $fs.Position = $base + [int64]$entry.offset
    $data = $br.ReadBytes([int]$entry.size)
    if ($data.Length -lt $entry.size) { throw 'Truncated package.json' }
    $pkg = [System.Text.Encoding]::UTF8.GetString($data) | ConvertFrom-Json
    if ($pkg.productName) { return [string]$pkg.productName }
    return [string]$pkg.name
  } finally {
    if ($br) { $br.Close() }
    if ($fs) { $fs.Close() }
  }
}

$exeItem = Get-ChildItem -LiteralPath $OdeDir -Filter '*.exe' | Where-Object { $_.Name -notmatch '^(Uninstall|updater|elevate)' } | Select-Object -First 1
if (-not $exeItem) { throw "ODE executable not found in $OdeDir" }
$exe = $exeItem.FullName
$resources = Join-Path $OdeDir 'resources'
$target = Join-Path $resources 'app.asar'

if (-not (Test-Path -LiteralPath $exe)) { throw "ODE executable not found: $exe" }
if (-not (Test-Path -LiteralPath $resources)) { throw "ODE resources folder not found: $resources" }

function Get-OdeProcessIds {
  @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.ExecutablePath -eq $exe } | ForEach-Object { [int]$_.ProcessId })
}

function Start-OdeApp {
  # DSH and other Electron-hosted shells inherit ELECTRON_RUN_AS_NODE=1.
  # A packaged Electron app must not inherit it when we launch it as a GUI.
  $saved = $env:ELECTRON_RUN_AS_NODE
  Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
  try {
    Start-Process -FilePath $exe -WorkingDirectory $OdeDir
  } finally {
    if ($null -ne $saved) { $env:ELECTRON_RUN_AS_NODE = $saved }
  }
}

function Open-OdeProcessIds {
  $ids = Get-OdeProcessIds
  if (-not $CloseRunning -and $ids.Count -gt 0) {
    throw "ODE is running (PID $($ids -join ', ')). Close ODE and run again, or pass -CloseRunning -Restart."
  }
  if ($ids.Count -gt 0) {
    Write-Host "Closing ODE gracefully..."
    Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Id -in $ids -and $_.MainWindowHandle -ne 0 } | ForEach-Object {
      try { [void]$_.CloseMainWindow() } catch {}
    }
    Start-Sleep -Seconds 3
    $left = Get-OdeProcessIds
    if ($left.Count -gt 0) {
      Write-Host "Stopping remaining ODE processes..."
      $left | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }
      Start-Sleep -Seconds 2
    }
  }
}

if ($Restore) {
  if (-not (Test-Path -LiteralPath $BackupPath)) { throw "Original backup not found: $BackupPath" }
  Open-OdeProcessIds
  Copy-Item -LiteralPath $BackupPath -Destination $target -Force
  Write-Host "Restored original ODE app.asar."
  if ($Restart) { Start-OdeApp }
  exit 0
}

if (-not (Test-Path -LiteralPath $AsarPath)) { throw "Built app.asar not found: $AsarPath" }
if (-not (Test-Path -LiteralPath $target)) { throw "Existing app.asar not found: $target" }
$identity = Get-AsarProductName $AsarPath
$targetIdentity = Get-AsarProductName $target
if ($identity -ne $targetIdentity) {
  throw ("Refusing to deploy ASAR with productName {0} over the existing ODE at {1} (productName {2}). Electron picks its userData folder from that name, so using an installer-runtime ASAR (ODE Game Center) against an original ODE would switch data folders and the original library would appear empty. Build a drop-in ASAR with build.mjs, which keeps the original ODE productName, and pass that as -AsarPath." -f $identity, $OdeDir, $targetIdentity)
}
$iconSource = Join-Path $PSScriptRoot 'assets\ode-game-center.ico'
$iconTarget = Join-Path $OdeDir 'ode-game-center.ico'
if (Test-Path -LiteralPath $iconSource) {
  Copy-Item -LiteralPath $iconSource -Destination $iconTarget -Force
  Write-Host "Controller icon ready: $iconTarget"
}
$backupDir = Split-Path -Parent $BackupPath
if (-not (Test-Path -LiteralPath $BackupPath)) {
  New-Item -ItemType Directory -Path $backupDir -Force | Out-Null
  Copy-Item -LiteralPath $target -Destination $BackupPath -Force
  Write-Host "Saved original app.asar backup to $BackupPath"
}

$newHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $AsarPath).Hash
$currentHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $target).Hash
if ($currentHash -eq $newHash) {
  Write-Host "ODE resources/app.asar already matches the built ODE Game Center."
} else {
  Open-OdeProcessIds
  Copy-Item -LiteralPath $AsarPath -Destination $target -Force
  $check = (Get-FileHash -Algorithm SHA256 -LiteralPath $target).Hash
  if ($check -ne $newHash) { throw "app.asar hash verification failed after copy." }
  Write-Host "Installed ODE Game Center renderer into $target"
}

if (-not $NoShortcut) {
  $desktop = [Environment]::GetFolderPath('Desktop')
  $lnk = Join-Path $desktop 'ODE Game Center.lnk'
  $ws = New-Object -ComObject WScript.Shell
  $shortcut = $ws.CreateShortcut($lnk)
  $shortcut.TargetPath = $exe
  $shortcut.WorkingDirectory = $OdeDir
  $shortcut.IconLocation = if (Test-Path -LiteralPath $iconTarget) { "$iconTarget,0" } else { "$exe,0" }
  $shortcut.Description = 'ODE Game Center - Epic style game storefront for ODE'
  $shortcut.Save()
  Write-Host "Desktop shortcut ready: $lnk"
}

if ($Restart) {
  Start-OdeApp
  Write-Host "ODE Game Center launched."
}
