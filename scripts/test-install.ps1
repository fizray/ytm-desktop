param([string]$BinaryPath = '')
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$qaDirectory = [IO.Path]::GetFullPath((Join-Path (Join-Path $projectRoot 'artifacts') ('install-qa-' + [Guid]::NewGuid().ToString('N'))))
$source = if ($BinaryPath) { [IO.Path]::GetFullPath($BinaryPath) } else { [IO.Path]::GetFullPath((Join-Path $projectRoot 'build/bin/ytmd.exe')) }

if (-not (Test-Path -LiteralPath $source)) {
    throw "Source binary not found: $source"
}
if (Get-NetTCPConnection -State Listen -LocalPort 34115 -ErrorAction SilentlyContinue) {
    throw 'QA port 34115 is already in use'
}

$profileDirectory = Join-Path $qaDirectory 'profile'
New-Item -ItemType Directory -Path $profileDirectory -Force | Out-Null
$sentinel = Join-Path $profileDirectory 'preserved.txt'
Set-Content -LiteralPath $sentinel -Value 'Keep application data'

$childProcess = $null
try {
    # Guardrail check: -QaRoot outside project artifacts must be rejected by install and uninstall.
    $outsideQa = Join-Path ([IO.Path]::GetTempPath()) 'ytmd-qa-outside'
    $qaRootRejected = $false
    try {
        & "$PSScriptRoot/install.ps1" -BinaryPath $source -QaRoot $outsideQa
    } catch {
        if ($_.Exception.Message -like '*QA root must be inside project artifacts*') {
            $qaRootRejected = $true
        } else {
            throw
        }
    }
    if (-not $qaRootRejected) { throw 'install.ps1 QA root safety check failed to reject outside path' }

    $uninstallQaRejected = $false
    try {
        & "$PSScriptRoot/uninstall.ps1" -QaRoot $outsideQa
    } catch {
        if ($_.Exception.Message -like '*QA root must be inside project artifacts*') {
            $uninstallQaRejected = $true
        } else {
            throw
        }
    }
    if (-not $uninstallQaRejected) { throw 'uninstall.ps1 QA root safety check failed to reject outside path' }

    & "$PSScriptRoot/install.ps1" -BinaryPath $source -QaRoot $qaDirectory
    $installed = [IO.Path]::GetFullPath((Join-Path (Join-Path $qaDirectory 'ytmd') 'ytmd.exe'))
    $shortcutPath = [IO.Path]::GetFullPath((Join-Path (Join-Path $qaDirectory 'StartMenu') 'ytmd.lnk'))
    if ((Get-FileHash -LiteralPath $installed).Hash -ne (Get-FileHash -LiteralPath $source).Hash) {
        throw 'Installed binary differs'
    }
    $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($shortcutPath)
    if ([IO.Path]::GetFullPath($shortcut.TargetPath) -ine $installed) {
        throw "Shortcut points elsewhere: $($shortcut.TargetPath) != $installed"
    }

    $expectedNotices = @('THIRD_PARTY_NOTICES.md')
    Get-ChildItem -LiteralPath (Join-Path $projectRoot 'licenses') -File | ForEach-Object {
        $expectedNotices += ('licenses/' + $_.Name)
    }
    foreach ($relative in $expectedNotices) {
        $notice = Join-Path (Split-Path $installed) $relative
        if (-not (Test-Path -LiteralPath $notice)) { throw "Missing license notice: $relative" }
        if ((Get-FileHash -LiteralPath $notice).Hash -ne (Get-FileHash -LiteralPath (Join-Path $projectRoot $relative)).Hash) {
            throw "License notice differs: $relative"
        }
    }

    # Exercise updating the same installation as well as launching the installed copy.
    & "$PSScriptRoot/install.ps1" -BinaryPath $source -QaRoot $qaDirectory
    $childProcess = Start-Process -FilePath $installed -ArgumentList @('--serve', '--data-dir', ('"' + (Join-Path $qaDirectory 'profile') + '"')) -WindowStyle Hidden -PassThru
    $status = $null
    for ($attempt = 0; $attempt -lt 40; $attempt++) {
        if ($childProcess.HasExited) { throw 'Installed application exited early' }
        try {
            $status = Invoke-RestMethod 'http://127.0.0.1:34115/api/status' -Headers @{ 'X-YTM-Client' = 'desktop' }
            break
        } catch {
            Start-Sleep -Milliseconds 250
        }
    }
    if (-not $status -or $status.google.connected -or $status.lastfm.connected) {
        throw 'Isolated installed application status invalid'
    }
    Stop-Process -Id $childProcess.Id
    $childProcess.WaitForExit()

    & "$PSScriptRoot/uninstall.ps1" -QaRoot $qaDirectory
    if ((Test-Path -LiteralPath $installed) -or (Test-Path -LiteralPath $shortcutPath)) {
        throw 'Uninstall left application files'
    }
    foreach ($relative in $expectedNotices) {
        $notice = Join-Path (Split-Path $installed) $relative
        if (Test-Path -LiteralPath $notice) { throw "Uninstall left license notice: $relative" }
    }
    if ((Get-Content -Raw -LiteralPath $sentinel).Trim() -ne 'Keep application data') {
        throw 'Uninstall changed application data'
    }

    & "$PSScriptRoot/uninstall.ps1" -QaRoot $qaDirectory

    $result = @{
        passed = $true
        qaRoot = $qaDirectory
        qaRootGuard = $qaRootRejected
        install = $true
        update = $true
        shortcut = $true
        noticesVerified = $expectedNotices.Count
        installedAppStatus = $true
        uninstall = $true
        repeatUninstall = $true
        dataPreserved = $true
    }
    $result | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $projectRoot 'artifacts/install-smoke.json')
    $result | ConvertTo-Json
} finally {
    if ($childProcess -and -not $childProcess.HasExited) {
        Stop-Process -Id $childProcess.Id
    }
}
