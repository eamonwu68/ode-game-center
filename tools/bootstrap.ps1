param(
  [Parameter(Mandatory=$true)][string]$InstallDir,
  [Parameter(Mandatory=$true)][string]$PayloadDir,
  [string]$Version = '0.0.0',
  [string]$PreviousVersion = '',
  [string]$LocalOdeSetup = '',
  [string]$Action = 'install'
)
# Installer bootstrap for ODE Game Center.
# Runs once per install / upgrade. On a clean PC it fetches the official ODE
# Setup from the vendor's website, verifies its SHA-256, installs the runtime
# into our private per-user directory, then applies our own UI overlay using
# ODE's bundled Electron executable in Node mode. No Node.js is required on the
# target computer, and no ODE binaries are included in our installer payload.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Add-Type -AssemblyName System.Net.Http

function Log([string]$message) {
  $line = (Get-Date -Format o) + ' ' + $message
  Write-Output $message
  try { Add-Content -LiteralPath $script:LogFile -Value $line -Encoding UTF8 } catch { }
}

function Get-Text([string]$url, [string]$referer, [System.Net.Http.HttpClient]$client) {
  $req = New-Object System.Net.Http.HttpRequestMessage([System.Net.Http.HttpMethod]::Get, $url)
  if ($referer) { $req.Headers.Referrer = [Uri]$referer }
  $resp = $client.SendAsync($req).GetAwaiter().GetResult()
  try {
    if (-not $resp.IsSuccessStatusCode) { throw "HTTP $([int]$resp.StatusCode) for $url" }
    return $resp.Content.ReadAsStringAsync().GetAwaiter().GetResult()
  } finally { $resp.Dispose() }
}

function Find-Direct([string]$html) {
  $matches = [regex]::Matches($html, 'href=["''](https://[^"'']+)["'']')
  foreach ($m in $matches) {
    $v = [System.Net.WebUtility]::HtmlDecode($m.Groups[1].Value)
    if ($v -match 'cmecloud|\.exe') {
      # Some mirror links are wrapped as https://download.kelongwo.uk/https://origin...
      if ($v -match '^https://[^/]+/https://') {
        $v = $v.Substring($v.IndexOf('https://', 8))
      }
      return $v
    }
  }
  return ''
}

$script:LogFile = Join-Path $InstallDir 'install-bootstrap.log'
$exitCode = 0
try {
  New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
  $runtimeDir = Join-Path $InstallDir 'runtime'
  if ($Action -eq 'stop') {
    $prefix = ($runtimeDir.TrimEnd([char]92) + [char]92).ToLowerInvariant()
    $stale = Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.ToLowerInvariant().StartsWith($prefix) }
    foreach ($proc in $stale) { Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue }
    if ($stale) { Start-Sleep -Milliseconds 800 }
    exit 0
  }
  if (-not (Test-Path -LiteralPath $PayloadDir)) { throw 'Payload directory not found' }
  $configPath = Join-Path $PayloadDir 'install-config.json'
  if (-not (Test-Path -LiteralPath $configPath)) { throw 'install-config.json not found' }
  $config = Get-Content -Raw -Encoding UTF8 -LiteralPath $configPath | ConvertFrom-Json
  $runtimeExe = Join-Path $runtimeDir ('ODE ' + [char]0x591A + [char]0x529F + [char]0x80FD + [char]0x52A9 + [char]0x624B + '.exe')
  $runtimeApar = Join-Path $runtimeDir 'resources\app.asar'
  New-Item -ItemType Directory -Path $runtimeDir -Force | Out-Null

  # Stop only processes that belong to this private runtime copy.
  $prefix = ($runtimeDir.TrimEnd([char]92) + [char]92).ToLowerInvariant()
  $stale = Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.ToLowerInvariant().StartsWith($prefix) }
  foreach ($proc in $stale) {
    Log ("Stopping running app pid " + $proc.ProcessId)
    Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue
  }
  if ($stale) { Start-Sleep -Milliseconds 700 }

  # Keep repair tooling + metadata on disk for future upgrades.
  $toolsDir = Join-Path $InstallDir 'tools'
  New-Item -ItemType Directory -Path $toolsDir -Force | Out-Null
  foreach ($name in @('patcher.js', 'patch-ode-main.js', 'asar-archive.js', 'bootstrap.ps1', '7za.exe', '7za-LICENSE.txt')) {
    $src = Join-Path $PayloadDir ('tools\' + $name)
    if (Test-Path -LiteralPath $src) { Copy-Item -LiteralPath $src -Destination (Join-Path $toolsDir $name) -Force }
  }
  foreach ($pair in @(@('version.json', 'version.json'), @('README.txt', 'README.txt'), @('icon.ico', 'ode-game-center.ico'))) {
    $src = Join-Path $PayloadDir $pair[0]
    if (Test-Path -LiteralPath $src) { Copy-Item -LiteralPath $src -Destination (Join-Path $InstallDir $pair[1]) -Force }
  }

  $needOde = $true
  if ((Test-Path -LiteralPath $runtimeExe) -and (Test-Path -LiteralPath $runtimeApar)) {
    if ((Get-Item -LiteralPath $runtimeApar).Length -gt 10000000) { $needOde = $false }
  }

  if ($needOde) {
    $baseline = $config.odeBaseline
    $sha = ([string]$baseline.sha256).ToLowerInvariant()
    $setupName = 'ODE-Setup-' + [string]$baseline.version + '.exe'
    $cacheDir = Join-Path $env:LOCALAPPDATA 'ODEGameCenter\cache'
    New-Item -ItemType Directory -Path $cacheDir -Force | Out-Null
    $cached = Join-Path $cacheDir $setupName
    $setupPath = ''
    $candidates = @()
    if ($LocalOdeSetup) { $candidates += $LocalOdeSetup }
    if ($env:ODE_GC_ODE_SETUP) { $candidates += $env:ODE_GC_ODE_SETUP }
    $candidates += $cached
    foreach ($candidate in $candidates) {
      if ($candidate -and (Test-Path -LiteralPath $candidate)) {
        $h = (Get-FileHash -Algorithm SHA256 -LiteralPath $candidate).Hash.ToLowerInvariant()
        if ($h -eq $sha) { $setupPath = $candidate; Log ('Using local official ODE Setup: ' + $candidate); break }
        else { Log ('Ignoring local ODE Setup with unexpected SHA-256: ' + $candidate) }
      }
    }

    if (-not $setupPath) {
      Log ('Downloading official ODE Setup ' + $baseline.version + ' from vendor...')
      $http = New-Object System.Net.Http.HttpClient
      $http.Timeout = [TimeSpan]::FromMinutes(20)
      [void]$http.DefaultRequestHeaders.TryAddWithoutValidation('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)')
      try {
        $pageHtml = ''
        $downloadPage = [string]$config.odeDownloadPage
        if ($downloadPage) {
          try { $pageHtml = Get-Text $downloadPage $downloadPage $http }
          catch { Log ('Configured ODE download page failed: ' + $_.Exception.Message) }
        }
        $direct = ''
        if ($pageHtml) { $direct = Find-Direct $pageHtml }
        if (-not $direct) {
          Log 'Resolving official download link from ODE page...'
          $page = [string]$config.odePageUrl
          $pageHtml = Get-Text $page $page $http
          $versionEsc = [regex]::Escape([string]$baseline.version)
          $anchors = [regex]::Matches($pageHtml, 'href=["'']([^"'']*?/download/\?path=[^"'']+)["''][^>]*>(?:\s|<[^>]+>)*([^<]*?)\s*<')
          $chosen = ''
          foreach ($a in $anchors) {
            $label = [System.Net.WebUtility]::HtmlDecode($a.Groups[2].Value)
            $href = [System.Net.WebUtility]::HtmlDecode($a.Groups[1].Value)
            if ($label -match $versionEsc -or $href -match $versionEsc) { $chosen = $href; break }
          }
          if (-not $chosen -and $anchors.Count -gt 0) { $chosen = [System.Net.WebUtility]::HtmlDecode($anchors[0].Groups[1].Value) }
          if (-not $chosen) { throw 'Could not find an ODE Setup download link on the official page' }
          if ($chosen.StartsWith('/')) { $chosen = ([Uri]$page).GetLeftPart([UriPartial]::Authority) + $chosen }
          Log 'Opening the ODE download page...'
          $dlHtml = Get-Text $chosen $chosen $http
          $direct = Find-Direct $dlHtml
          if (-not $direct) { throw 'Could not resolve the official ODE installer direct link' }
        }
        Log 'Downloading the official ODE installer (about 72 MB)...'
        $req = New-Object System.Net.Http.HttpRequestMessage([System.Net.Http.HttpMethod]::Get, $direct)
        if ($config.odeDownloadPage) { try { $req.Headers.Referrer = [Uri]([string]$config.odeDownloadPage) } catch { } }
        $resp = $http.SendAsync($req, [System.Net.Http.HttpCompletionOption]::ResponseHeadersRead).GetAwaiter().GetResult()
        if (-not $resp.IsSuccessStatusCode) { throw ('Official ODE download returned HTTP ' + [int]$resp.StatusCode) }
        $tmp = $cached + '.download'
        if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Force }
        $inStream = $resp.Content.ReadAsStreamAsync().GetAwaiter().GetResult()
        $outStream = [System.IO.File]::Open($tmp, [System.IO.FileMode]::Create, [System.IO.FileAccess]::Write)
        try { $inStream.CopyTo($outStream, 1048576) } finally { $outStream.Close(); $inStream.Close(); $resp.Dispose() }
        $actual = (Get-FileHash -Algorithm SHA256 -LiteralPath $tmp).Hash.ToLowerInvariant()
        if ($actual -ne $sha) {
          Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
          throw ('Downloaded official ODE Setup failed SHA-256 verification (expected ' + $sha + ', got ' + $actual + '). Download ODE Setup ' + [string]$baseline.version + ' manually from ' + [string]$config.odePageUrl + ' and place it next to this installer as ' + $setupName + ', then retry.')
        }
        Move-Item -LiteralPath $tmp -Destination $cached -Force
        $setupPath = $cached
      } finally {
        $http.Dispose()
      }
    }

    # Extract the official installer's files into our private runtime directory
    # instead of running the vendor's NSIS installer. This avoids modifying the
    # registry or an existing official ODE installation on the friend's PC, and
    # works with spaces / Chinese characters in the chosen install path.
    $sevenZip = Join-Path $toolsDir '7za.exe'
    if (-not (Test-Path -LiteralPath $sevenZip)) { $sevenZip = Join-Path $PayloadDir 'tools\7za.exe' }
    if (-not (Test-Path -LiteralPath $sevenZip)) { throw '7za.exe extractor was not found in the installer payload' }
    Log 'Extracting official ODE runtime files into the private runtime directory...'
    New-Item -ItemType Directory -Path $runtimeDir -Force | Out-Null
    $extractArgs = 'x "-o' + $runtimeDir + '" -y "' + $setupPath + '"'
    $p7 = Start-Process -FilePath $sevenZip -ArgumentList $extractArgs -PassThru -Wait -WindowStyle Hidden
    Log ('7-Zip extraction exit code: ' + $p7.ExitCode)
    if (($p7.ExitCode -ne 0) -and ($p7.ExitCode -ne 1)) {
      throw ('Could not extract the official ODE Setup archive (7-Zip exit code ' + $p7.ExitCode + ')')
    }
    for ($i = 0; $i -lt 24; $i++) {
      if ((Test-Path -LiteralPath $runtimeExe) -and (Test-Path -LiteralPath $runtimeApar)) { break }
      Start-Sleep -Milliseconds 500
    }
    if (-not ((Test-Path -LiteralPath $runtimeExe) -and (Test-Path -LiteralPath $runtimeApar))) {
      throw ('Official ODE runtime files were not extracted correctly into ' + $runtimeDir)
    }
  } else {
    Log 'Existing ODE runtime found; applying ODE Game Center overlay (upgrade/repair).'
  }

  Log 'Applying ODE Game Center renderer overlay...'
  $patcher = Join-Path $toolsDir 'patcher.js'
  $patchOutFile = Join-Path $env:TEMP ('ode-gc-patch-' + $PID + '.out.txt')
  $patchErrFile = Join-Path $env:TEMP ('ode-gc-patch-' + $PID + '.err.txt')
  $patchArgLine = '"' + $patcher + '" --runtime "' + $runtimeDir + '" --payload "' + $PayloadDir + '" --app-version "' + $Version + '" --product-name "ODE Game Center"'
  $env:ELECTRON_RUN_AS_NODE = '1'
  try {
    $patchProcess = Start-Process -FilePath $runtimeExe -ArgumentList $patchArgLine -PassThru -Wait -WindowStyle Hidden -RedirectStandardOutput $patchOutFile -RedirectStandardError $patchErrFile
    if ($patchProcess) { $patchCode = $patchProcess.ExitCode } else { $patchCode = -1 }
  } finally {
    Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
  }
  if (Test-Path -LiteralPath $patchOutFile) {
    foreach ($line in Get-Content -LiteralPath $patchOutFile -Encoding UTF8) { Log ([string]$line) }
    Remove-Item -LiteralPath $patchOutFile -Force -ErrorAction SilentlyContinue
  }
  if (Test-Path -LiteralPath $patchErrFile) {
    foreach ($line in Get-Content -LiteralPath $patchErrFile -Encoding UTF8) { Log ([string]$line) }
    Remove-Item -LiteralPath $patchErrFile -Force -ErrorAction SilentlyContinue
  }
  if ($patchCode -ne 0) { throw ('Patcher failed with exit code ' + $patchCode) }

  $feed = ''
  if ($env:ODE_GC_FEED_URL) { $feed = [string]$env:ODE_GC_FEED_URL } elseif ($config.feedUrl) { $feed = [string]$config.feedUrl }
  $updateCfg = Join-Path $runtimeDir 'update-config.json'
  if ($feed -or -not (Test-Path -LiteralPath $updateCfg)) {
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($updateCfg, (@{ feedUrl = $feed; autoCheck = $true } | ConvertTo-Json -Compress), $utf8)
  }

  $meta = @{
    version = $Version
    previousVersion = $PreviousVersion
    installedAt = (Get-Date).ToUniversalTime().ToString('o')
    productName = 'ODE Game Center'
    odeBaseline = [string]$config.odeBaseline.version
    feedUrl = $feed
  }
  $utf8 = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText((Join-Path $InstallDir 'install-info.json'), ($meta | ConvertTo-Json), $utf8)
  Log ('ODE Game Center ' + $Version + ' applied successfully.')
} catch {
  $exitCode = 1
  $msg = $_.Exception.Message
  try { Log ('ERROR: ' + $msg) } catch { Write-Output ('ERROR: ' + $msg) }
  try {
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText((Join-Path $InstallDir 'install-error.txt'), $msg, $utf8)
  } catch { }
}
exit $exitCode
