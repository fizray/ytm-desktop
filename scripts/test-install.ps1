$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$qaDirectory = Join-Path $projectRoot ('artifacts/install-qa-' + [Guid]::NewGuid().ToString('N'))
$source = Join-Path $projectRoot 'build/bin/ytmusic-desktop-native-media.exe'
if (Get-NetTCPConnection -State Listen -LocalPort 34115 -ErrorAction SilentlyContinue) { throw 'QA port 34115 is already in use' }
New-Item -ItemType Directory -Path (Join-Path $qaDirectory 'profile') -Force | Out-Null
$sentinel = Join-Path $qaDirectory 'profile/preserved.txt'
Set-Content -LiteralPath $sentinel -Value 'Keep application data'
$childProcess = $null
try {
    & "$PSScriptRoot/install.ps1" -BinaryPath $source -QaRoot $qaDirectory
    $installed = Join-Path $qaDirectory 'Programs/ytmusic-desktop/ytmusic-desktop.exe'
    $shortcutPath = Join-Path $qaDirectory 'StartMenu/YouTube Music Desktop.lnk'
    if ((Get-FileHash -LiteralPath $installed).Hash -ne (Get-FileHash -LiteralPath $source).Hash) { throw 'Installed binary differs' }
    $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($shortcutPath)
    if ($shortcut.TargetPath -ne $installed) { throw 'Shortcut points elsewhere' }
    foreach ($relative in @('THIRD_PARTY_NOTICES.md','licenses/JAMC-APACHE-2.0.txt')) {
        $notice=Join-Path (Split-Path $installed) $relative
        if ((Get-FileHash -LiteralPath $notice).Hash -ne (Get-FileHash -LiteralPath (Join-Path $projectRoot $relative)).Hash) {throw 'License notice differs'}
    }
    # Exercise updating the same installation as well as launching the installed copy.
    & "$PSScriptRoot/install.ps1" -BinaryPath $source -QaRoot $qaDirectory
    $childProcess = Start-Process -FilePath $installed -ArgumentList @('--serve','--data-dir',('"' + (Join-Path $qaDirectory 'profile') + '"')) -WindowStyle Hidden -PassThru
    $status = $null
    for ($attempt=0; $attempt -lt 40; $attempt++) {
        if ($childProcess.HasExited) { throw 'Installed application exited early' }
        try { $status = Invoke-RestMethod 'http://127.0.0.1:34115/api/status' -Headers @{'X-YTM-Client'='desktop'}; break } catch { Start-Sleep -Milliseconds 250 }
    }
    if (-not $status -or $status.google.connected -or $status.lastfm.connected) { throw 'Isolated installed application status invalid' }
    Stop-Process -Id $childProcess.Id
    $childProcess.WaitForExit()
    & "$PSScriptRoot/uninstall.ps1" -QaRoot $qaDirectory
    if ((Test-Path -LiteralPath $installed) -or (Test-Path -LiteralPath $shortcutPath)) { throw 'Uninstall left application files' }
    if ((Get-Content -Raw -LiteralPath $sentinel).Trim() -ne 'Keep application data') { throw 'Uninstall changed application data' }
    & "$PSScriptRoot/uninstall.ps1" -QaRoot $qaDirectory
    $result = @{passed=$true;qaRoot=$qaDirectory;install=$true;update=$true;shortcut=$true;installedAppStatus=$true;uninstall=$true;repeatUninstall=$true;dataPreserved=$true}
    $result | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $projectRoot 'artifacts/install-smoke.json')
    $result | ConvertTo-Json
} finally {
    if ($childProcess -and -not $childProcess.HasExited) { Stop-Process -Id $childProcess.Id }
}
