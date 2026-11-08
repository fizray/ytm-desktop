$ErrorActionPreference = 'Stop'
$root = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$outputDir = Join-Path $root 'artifacts\audio-probe'
New-Item -ItemType Directory -Force -Path $outputDir | Out-Null
Add-Type -Path (Join-Path $PSScriptRoot 'WasapiProbe.cs')
$result = [WasapiProbe]::RunCandidates()
$record = [ordered]@{
  timestamp = [DateTime]::UtcNow.ToString('o')
  endpoint = 'Windows default render endpoint'
  result = $result
  limitations = @('Silent packet only; no audible output', 'Seek and volume cannot be evaluated with a silent packet', 'Single machine and endpoint')
}
$path = Join-Path $outputDir 'result.json'
$record | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $path
$record | ConvertTo-Json -Depth 4
