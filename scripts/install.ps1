param(
    [switch]$Launch,
    [string]$BinaryPath = '',
    [string]$QaRoot = ''
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot

if ($BinaryPath) {
    $binary = [IO.Path]::GetFullPath($BinaryPath)
} elseif (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'ytmd.exe')) {
    $binary = Join-Path $PSScriptRoot 'ytmd.exe'
} else {
    $binary = Join-Path $projectRoot 'build/bin/ytmd.exe'
}

if (-not (Test-Path -LiteralPath $binary)) {
    throw 'Build the app first with scripts/build.ps1'
}

$noticeRoot = if (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'THIRD_PARTY_NOTICES.md')) {
    $PSScriptRoot
} else {
    $projectRoot
}

$installDirectory = Join-Path $env:LOCALAPPDATA 'ytmd'
$shortcutDirectory = [Environment]::GetFolderPath('Programs')
if ($QaRoot) {
    $qaDirectory = [IO.Path]::GetFullPath($QaRoot).TrimEnd([IO.Path]::DirectorySeparatorChar, [IO.Path]::AltDirectorySeparatorChar)
    $artifactRoot = [IO.Path]::GetFullPath((Join-Path $projectRoot 'artifacts')).TrimEnd([IO.Path]::DirectorySeparatorChar, [IO.Path]::AltDirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
    if (-not $qaDirectory.StartsWith($artifactRoot, [StringComparison]::OrdinalIgnoreCase)) {
        throw 'QA root must be inside project artifacts'
    }
    if ($Launch) {
        throw 'Use an explicit isolated data directory to launch the QA installation'
    }
    $installDirectory = Join-Path $qaDirectory 'ytmd'
    $shortcutDirectory = Join-Path $qaDirectory 'StartMenu'
}

$installDirectory = [IO.Path]::GetFullPath($installDirectory)
$shortcutDirectory = [IO.Path]::GetFullPath($shortcutDirectory)
New-Item -ItemType Directory -Path $installDirectory -Force | Out-Null
New-Item -ItemType Directory -Path $shortcutDirectory -Force | Out-Null

$installedBinary = [IO.Path]::GetFullPath((Join-Path $installDirectory 'ytmd.exe'))
Copy-Item -LiteralPath $binary -Destination $installedBinary -Force
Copy-Item -LiteralPath (Join-Path $noticeRoot 'THIRD_PARTY_NOTICES.md') -Destination (Join-Path $installDirectory 'THIRD_PARTY_NOTICES.md') -Force

$licensesSource = Join-Path $noticeRoot 'licenses'
$licensesDest = Join-Path $installDirectory 'licenses'
New-Item -ItemType Directory -Path $licensesDest -Force | Out-Null
Get-ChildItem -LiteralPath $licensesSource -File | ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $licensesDest $_.Name) -Force
}

$shortcutPath = Join-Path $shortcutDirectory 'ytmd.lnk'
$shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($shortcutPath)
$shortcut.TargetPath = $installedBinary
$shortcut.WorkingDirectory = $installDirectory
$shortcut.Description = 'ytmd - Personal music workspace'
$shortcut.Save()

Write-Output "Installed: $installedBinary"
Write-Output 'App data is kept separately in %APPDATA%\ytmd. No startup entry was created.'
if ($Launch) {
    Start-Process -FilePath $installedBinary -WindowStyle Hidden
}
