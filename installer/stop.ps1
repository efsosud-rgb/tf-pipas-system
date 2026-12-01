$ErrorActionPreference = 'SilentlyContinue'

$appRoot = Split-Path -Parent $PSScriptRoot
$phpExe = Join-Path $appRoot 'runtime\php\php.exe'
$aiExe = Join-Path $appRoot 'ai-service\TF-Pipas-AI.exe'
$runDir = Join-Path $env:LOCALAPPDATA 'TF Pipas\run'

function Stop-OwnedProcess([string]$PidFile, [string]$ExpectedPath, [string]$CommandMarker) {
    if (-not (Test-Path $PidFile)) { return }
    $rawPid = (Get-Content -LiteralPath $PidFile -Raw).Trim()
    $processId = 0
    if (-not [int]::TryParse($rawPid, [ref]$processId)) {
        Remove-Item -LiteralPath $PidFile -Force
        return
    }

    $process = Get-CimInstance Win32_Process -Filter "ProcessId = $processId"
    if ($null -ne $process -and
        $process.ExecutablePath -and
        $process.ExecutablePath.Equals($ExpectedPath, [StringComparison]::OrdinalIgnoreCase) -and
        $process.CommandLine -like "*$CommandMarker*") {
        Stop-Process -Id $processId -Force
    }
    Remove-Item -LiteralPath $PidFile -Force
}

Stop-OwnedProcess (Join-Path $runDir 'backend.pid') $phpExe '127.0.0.1:8000'
Stop-OwnedProcess (Join-Path $runDir 'ai.pid') $aiExe 'TF-Pipas-AI'
Write-Host 'Serviços locais do TF Pipas encerrados.'
