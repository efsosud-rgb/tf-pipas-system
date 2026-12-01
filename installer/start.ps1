param([switch]$NoBrowser)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$appRoot = Split-Path -Parent $PSScriptRoot
$backendDir = Join-Path $appRoot 'backend'
$phpDir = Join-Path $appRoot 'runtime\php'
$phpExe = Join-Path $phpDir 'php.exe'
$phpIni = Join-Path $phpDir 'php.ini'
$aiDir = Join-Path $appRoot 'ai-service'
$aiExe = Join-Path $aiDir 'TF-Pipas-AI.exe'

$dataRoot = Join-Path $env:LOCALAPPDATA 'TF Pipas'
$dataDir = Join-Path $dataRoot 'data'
$backupDir = Join-Path $dataRoot 'backups'
$logDir = Join-Path $dataRoot 'logs'
$runDir = Join-Path $dataRoot 'run'
$dbFile = Join-Path $dataDir 'database.sqlite'
$envFile = Join-Path $backendDir '.env'

foreach ($path in @($dataDir, $backupDir, $logDir, $runDir)) {
    New-Item -ItemType Directory -Force -Path $path | Out-Null
}

function Stop-WithError([string]$Message) {
    Write-Host ''
    Write-Host "ERRO: $Message" -ForegroundColor Red
    Write-Host "Logs: $logDir"
    Read-Host 'Pressione Enter para fechar'
    exit 1
}

function Test-BackendHealth {
    try {
        $result = Invoke-RestMethod -Uri 'http://127.0.0.1:8000/api/health' -TimeoutSec 2
        return ($result.status -eq 'healthy' -and $result.system -like '*TF Pipas*')
    } catch {
        return $false
    }
}

function Test-AiHealth {
    try {
        $result = Invoke-RestMethod -Uri 'http://127.0.0.1:8001/health' -TimeoutSec 2
        return ($result.status -eq 'healthy' -and $result.service -eq 'tf-pipas-ai-service')
    } catch {
        return $false
    }
}

if (-not (Test-Path $phpExe)) {
    Stop-WithError 'O runtime PHP não foi encontrado. Reinstale o TF Pipas.'
}
if (-not (Test-Path $backendDir)) {
    Stop-WithError 'Os arquivos do backend não foram encontrados. Reinstale o TF Pipas.'
}

# Extensões PHP locais: o computador da loja não precisa ter PHP instalado.
$phpExtDir = (Join-Path $phpDir 'ext').Replace('\', '/')
@"
extension_dir="$phpExtDir"
extension=pdo_sqlite
extension=sqlite3
extension=mbstring
extension=openssl
extension=curl
extension=fileinfo
extension=zip
extension=dom
extension=simplexml
extension=xmlreader
extension=xmlwriter
date.timezone=America/Sao_Paulo
memory_limit=512M
max_execution_time=120
upload_max_filesize=20M
post_max_size=20M
display_errors=Off
log_errors=On
"@ | Set-Content -Path $phpIni -Encoding ASCII

$dbPathForEnv = $dbFile.Replace('\', '/')
if (-not (Test-Path $envFile)) {
    @"
APP_NAME="TF Pipas System"
APP_ENV=production
APP_KEY=
APP_DEBUG=false
APP_URL=http://127.0.0.1:8000
APP_TIMEZONE=America/Sao_Paulo
APP_LOCALE=pt_BR
APP_FALLBACK_LOCALE=pt_BR
APP_FAKER_LOCALE=pt_BR
LOG_CHANNEL=single
LOG_LEVEL=warning
FRONTEND_ORIGINS=http://127.0.0.1:8000
BCRYPT_ROUNDS=12
DB_CONNECTION=sqlite
DB_DATABASE="$dbPathForEnv"
DB_FOREIGN_KEYS=true
SESSION_DRIVER=database
SESSION_LIFETIME=120
SESSION_ENCRYPT=true
SESSION_PATH=/
SESSION_DOMAIN=null
SESSION_SECURE_COOKIE=false
CACHE_STORE=database
QUEUE_CONNECTION=database
BROADCAST_CONNECTION=log
FILESYSTEM_DISK=local
MAIL_MAILER=log
"@ | Set-Content -Path $envFile -Encoding UTF8
}

# Não execute migrations enquanto outra instância do ERP estiver aberta.
if (Test-BackendHealth) {
    if (-not $NoBrowser) {
        Start-Process 'http://127.0.0.1:8000/'
    }
    exit 0
}

$databaseExists = (Test-Path $dbFile) -and ((Get-Item $dbFile).Length -gt 0)
if ($databaseExists) {
    $backupName = 'database-before-migration-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.sqlite'
    Copy-Item -LiteralPath $dbFile -Destination (Join-Path $backupDir $backupName) -Force
    Get-ChildItem -LiteralPath $backupDir -Filter 'database-before-migration-*.sqlite' |
        Sort-Object LastWriteTime -Descending |
        Select-Object -Skip 10 |
        Remove-Item -Force
} else {
    New-Item -ItemType File -Force -Path $dbFile | Out-Null
    & $phpExe -c $phpIni artisan key:generate --force --no-interaction
    if ($LASTEXITCODE -ne 0) {
        Stop-WithError 'Não foi possível gerar a chave de segurança da aplicação.'
    }
}

Push-Location $backendDir
try {
    & $phpExe -c $phpIni artisan migrate --force --no-interaction
    if ($LASTEXITCODE -ne 0) {
        Stop-WithError 'As migrations do banco não foram concluídas. O backup anterior foi preservado.'
    }

    if (-not $databaseExists) {
        Write-Host ''
        Write-Host 'CONFIGURAÇÃO INICIAL DO TF PIPAS' -ForegroundColor Cyan
        Write-Host 'Crie agora o usuário administrador. A senha deve ter pelo menos 12 caracteres.'
        & $phpExe -c $phpIni artisan tf-pipas:create-admin
        if ($LASTEXITCODE -ne 0) {
            Stop-WithError 'Não foi possível criar o administrador. Execute novamente o atalho TF Pipas para repetir a configuração.'
        }
    }
} finally {
    Pop-Location
}

# O serviço atende somente o próprio PC (127.0.0.1), sem exposição à rede da loja.
$backendProcess = Start-Process -FilePath $phpExe -ArgumentList @('-c', $phpIni, '-S', '127.0.0.1:8000', '-t', 'public') -WorkingDirectory $backendDir -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDir 'backend-out.log') -RedirectStandardError (Join-Path $logDir 'backend-error.log') -PassThru
Set-Content -Path (Join-Path $runDir 'backend.pid') -Value $backendProcess.Id -Encoding ASCII

$env:ERP_API_BASE_URL = 'http://127.0.0.1:8000/api'
$env:OLLAMA_BASE_URL = 'http://127.0.0.1:11434'
$env:OLLAMA_MODEL = 'qwen3.5:14b'
$env:FRONTEND_ORIGINS = 'http://127.0.0.1:8000'

if ((Test-Path $aiExe) -and -not (Test-AiHealth)) {
    $aiProcess = Start-Process -FilePath $aiExe -WorkingDirectory $aiDir -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDir 'ai-out.log') -RedirectStandardError (Join-Path $logDir 'ai-error.log') -PassThru
    Set-Content -Path (Join-Path $runDir 'ai.pid') -Value $aiProcess.Id -Encoding ASCII
}

$backendReady = $false
for ($attempt = 0; $attempt -lt 30; $attempt++) {
    if (Test-BackendHealth) {
        $backendReady = $true
        break
    }
    Start-Sleep -Seconds 1
}
if (-not $backendReady) {
    Stop-WithError 'O servidor local não iniciou na porta 8000. Consulte backend-error.log.'
}

if (-not $NoBrowser) {
    Start-Process 'http://127.0.0.1:8000/'
}
exit 0
