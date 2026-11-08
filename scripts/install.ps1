param([switch]$Launch,[string]$BinaryPath='',[string]$QaRoot='')
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$binary = if($BinaryPath){[IO.Path]::GetFullPath($BinaryPath)}else{Join-Path $projectRoot 'build/bin/ytmusic-desktop.exe'}
if (-not (Test-Path -LiteralPath $binary)) { throw 'Build the app first with scripts/build.ps1' }
$installDirectory = Join-Path $env:LOCALAPPDATA 'Programs/ytmusic-desktop'
$shortcutDirectory = [Environment]::GetFolderPath('Programs')
if ($QaRoot) {
    $qaDirectory = [IO.Path]::GetFullPath($QaRoot)
    $artifactRoot = [IO.Path]::GetFullPath((Join-Path $projectRoot 'artifacts')) + [IO.Path]::DirectorySeparatorChar
    if (-not $qaDirectory.StartsWith($artifactRoot, [StringComparison]::OrdinalIgnoreCase)) { throw 'QA root must be inside project artifacts' }
    if ($Launch) { throw 'Use an explicit isolated data directory to launch the QA installation' }
    $installDirectory = Join-Path $qaDirectory 'Programs/ytmusic-desktop'
    $shortcutDirectory = Join-Path $qaDirectory 'StartMenu'
}
New-Item -ItemType Directory -Path $installDirectory -Force | Out-Null
New-Item -ItemType Directory -Path $shortcutDirectory -Force | Out-Null
$installedBinary = Join-Path $installDirectory 'ytmusic-desktop.exe'
Copy-Item -LiteralPath $binary -Destination $installedBinary -Force
Copy-Item -LiteralPath (Join-Path $projectRoot 'THIRD_PARTY_NOTICES.md') -Destination (Join-Path $installDirectory 'THIRD_PARTY_NOTICES.md') -Force
New-Item -ItemType Directory -Path (Join-Path $installDirectory 'licenses') -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $projectRoot 'licenses/JAMC-APACHE-2.0.txt') -Destination (Join-Path $installDirectory 'licenses/JAMC-APACHE-2.0.txt') -Force
$shortcutPath = Join-Path $shortcutDirectory 'YouTube Music Desktop.lnk'
$shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($shortcutPath)
$shortcut.TargetPath = $installedBinary
$shortcut.WorkingDirectory = $installDirectory
$shortcut.Description = 'Personal music workspace'
$shortcut.Save()
Write-Output "Installed: $installedBinary"
Write-Output 'App data is kept separately in %APPDATA%/ytmusic-desktop. No startup entry was created.'
if ($Launch) { Start-Process -FilePath $installedBinary -WindowStyle Hidden }
