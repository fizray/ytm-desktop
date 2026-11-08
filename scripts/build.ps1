param([switch]$SkipInstall)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Push-Location $projectRoot
try {
    Push-Location (Join-Path $projectRoot 'frontend')
    try {
        if (-not $SkipInstall) { npm ci; if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed' } }
        npm run build
        if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed' }
    } finally { Pop-Location }
    go test ./...
    if ($LASTEXITCODE -ne 0) { throw 'Go tests failed' }
    go build -trimpath -ldflags '-H windowsgui -s -w' -o build/bin/ytmusic-desktop.exe .
    if ($LASTEXITCODE -ne 0) { throw 'Windows build failed' }
    Copy-Item -LiteralPath 'THIRD_PARTY_NOTICES.md' -Destination 'build/bin/THIRD_PARTY_NOTICES.md' -Force
    New-Item -ItemType Directory -Path 'build/bin/licenses' -Force | Out-Null
    Copy-Item -LiteralPath 'licenses/JAMC-APACHE-2.0.txt' -Destination 'build/bin/licenses/JAMC-APACHE-2.0.txt' -Force
    Get-Item -LiteralPath (Join-Path $projectRoot 'build/bin/ytmusic-desktop.exe') | Select-Object FullName,Length,LastWriteTime
} finally { Pop-Location }
