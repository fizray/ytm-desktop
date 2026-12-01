param(
    [switch]$SkipInstall,
    [switch]$SkipTests
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Push-Location $projectRoot
try {
    Push-Location (Join-Path $projectRoot 'frontend')
    try {
        if (-not $SkipInstall) {
            npm ci
            if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed' }
        }
        npm run build
        if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed' }
    } finally { Pop-Location }

    if (-not $SkipTests) {
        go test ./...
        if ($LASTEXITCODE -ne 0) { throw 'Go tests failed' }
    }

    New-Item -ItemType Directory -Path 'build/bin' -Force | Out-Null
    go build -trimpath -ldflags '-H windowsgui -s -w' -o build/bin/ytmd.exe .
    if ($LASTEXITCODE -ne 0) { throw 'Windows build failed' }

    Copy-Item -LiteralPath 'THIRD_PARTY_NOTICES.md' -Destination 'build/bin/THIRD_PARTY_NOTICES.md' -Force
    $licensesDest = Join-Path $projectRoot 'build/bin/licenses'
    New-Item -ItemType Directory -Path $licensesDest -Force | Out-Null
    Get-ChildItem -LiteralPath (Join-Path $projectRoot 'licenses') -File | ForEach-Object {
        Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $licensesDest $_.Name) -Force
    }

    Get-Item -LiteralPath (Join-Path $projectRoot 'build/bin/ytmd.exe') | Select-Object FullName, Length, LastWriteTime
} finally { Pop-Location }
