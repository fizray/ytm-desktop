param([string]$QaRoot='')
$ErrorActionPreference = 'Stop'
$targetDirectory = [IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'Programs/ytmusic-desktop'))
$expectedParent = [IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'Programs'))
$shortcutDirectory = [Environment]::GetFolderPath('Programs')
if ($QaRoot) {
    $projectRoot = Split-Path -Parent $PSScriptRoot
    $qaDirectory = [IO.Path]::GetFullPath($QaRoot)
    $artifactRoot = [IO.Path]::GetFullPath((Join-Path $projectRoot 'artifacts')) + [IO.Path]::DirectorySeparatorChar
    if (-not $qaDirectory.StartsWith($artifactRoot, [StringComparison]::OrdinalIgnoreCase)) { throw 'QA root must be inside project artifacts' }
    $expectedParent = Join-Path $qaDirectory 'Programs'
    $targetDirectory = Join-Path $expectedParent 'ytmusic-desktop'
    $shortcutDirectory = Join-Path $qaDirectory 'StartMenu'
}
if ([IO.Path]::GetDirectoryName($targetDirectory) -ne $expectedParent) { throw 'Unexpected install directory' }
$binary = Join-Path $targetDirectory 'ytmusic-desktop.exe'
$shortcut = Join-Path $shortcutDirectory 'YouTube Music Desktop.lnk'
if (Test-Path -LiteralPath $binary) { Remove-Item -LiteralPath $binary }
if (Test-Path -LiteralPath $shortcut) { Remove-Item -LiteralPath $shortcut }
foreach ($relative in @('THIRD_PARTY_NOTICES.md','licenses/JAMC-APACHE-2.0.txt')) {
    $noticePath = Join-Path $targetDirectory $relative
    if (Test-Path -LiteralPath $noticePath) { Remove-Item -LiteralPath $noticePath }
}
Write-Output 'Application removed. Preferences and account data were preserved; disconnect accounts inside the app before uninstalling if desired.'
