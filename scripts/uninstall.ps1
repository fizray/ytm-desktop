param([string]$QaRoot = '')
$ErrorActionPreference = 'Stop'

$expectedParent = [IO.Path]::GetFullPath($env:LOCALAPPDATA).TrimEnd([IO.Path]::DirectorySeparatorChar, [IO.Path]::AltDirectorySeparatorChar)
$targetDirectory = [IO.Path]::GetFullPath((Join-Path $expectedParent 'ytmd'))
$shortcutDirectory = [Environment]::GetFolderPath('Programs')
if ($QaRoot) {
    $projectRoot = Split-Path -Parent $PSScriptRoot
    $qaDirectory = [IO.Path]::GetFullPath($QaRoot).TrimEnd([IO.Path]::DirectorySeparatorChar, [IO.Path]::AltDirectorySeparatorChar)
    $artifactRoot = [IO.Path]::GetFullPath((Join-Path $projectRoot 'artifacts')).TrimEnd([IO.Path]::DirectorySeparatorChar, [IO.Path]::AltDirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
    if (-not $qaDirectory.StartsWith($artifactRoot, [StringComparison]::OrdinalIgnoreCase)) {
        throw 'QA root must be inside project artifacts'
    }
    $expectedParent = $qaDirectory
    $targetDirectory = Join-Path $expectedParent 'ytmd'
    $shortcutDirectory = Join-Path $qaDirectory 'StartMenu'
}

if ([IO.Path]::GetDirectoryName($targetDirectory) -ine $expectedParent) {
    throw 'Unexpected install directory'
}

$binary = Join-Path $targetDirectory 'ytmd.exe'
$shortcut = Join-Path $shortcutDirectory 'ytmd.lnk'
if (Test-Path -LiteralPath $binary) { Remove-Item -LiteralPath $binary }
if (Test-Path -LiteralPath $shortcut) { Remove-Item -LiteralPath $shortcut }

$noticeFile = Join-Path $targetDirectory 'THIRD_PARTY_NOTICES.md'
if (Test-Path -LiteralPath $noticeFile) { Remove-Item -LiteralPath $noticeFile }

$licensesDir = Join-Path $targetDirectory 'licenses'
if (Test-Path -LiteralPath $licensesDir) {
    Get-ChildItem -LiteralPath $licensesDir -Filter '*.txt' -File | ForEach-Object {
        Remove-Item -LiteralPath $_.FullName
    }
    if (-not (Get-ChildItem -LiteralPath $licensesDir -Force)) {
        Remove-Item -LiteralPath $licensesDir
    }
}
if ((Test-Path -LiteralPath $targetDirectory) -and -not (Get-ChildItem -LiteralPath $targetDirectory -Force)) {
    Remove-Item -LiteralPath $targetDirectory
}

Write-Output 'ytmd removed. Preferences and account data in %APPDATA%\ytmd were preserved; disconnect accounts inside the app before uninstalling if desired.'
