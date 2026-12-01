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

function Start-AiService {
    if (-not (Test-Path $aiExe) -or (Test-AiHealth)) { return }

    $env:ERP_API_BASE_URL = 'http://127.0.0.1:8000/api'
    $env:OLLAMA_BASE_URL = 'http://127.0.0.1:11434'
    $env:OLLAMA_MODEL = 'qwen3.5:14b'
    $env:FRONTEND_ORIGINS = 'http://127.0.0.1:8000'

    $aiProcess = Start-Process -FilePath $aiExe -WorkingDirectory $aiDir -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDir 'ai-out.log') -RedirectStandardError (Join-Path $logDir 'ai-error.log') -PassThru
    Set-Content -Path (Join-Path $runDir 'ai.pid') -Value $aiProcess.Id -Encoding ASCII
}

if (-not (Test-Path $phpExe)) {
    Stop-WithError 'O runtime PHP não foi encontrado. Reinstale o TF Pipas.'
}
if (-not (Test-Path $backendDir)) {
    Stop-WithError 'Os arquivos do backend não foram encontrados. Reinstale o TF Pipas.'
}

# Extensões PHP locais: o computador da loja não precisa ter PHP instalado.
$phpExtDir = (Join-Path $phpDir 'ext').Replace('\', '/')
$phpIniContent = @"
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
"@
[System.IO.File]::WriteAllText($phpIni, $phpIniContent, [System.Text.UTF8Encoding]::new($false))

$dbPathForEnv = $dbFile.Replace('\', '/')
$envWasCreated = -not (Test-Path $envFile)
if ($envWasCreated) {
    $envContent = @"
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
"@
    [System.IO.File]::WriteAllText($envFile, $envContent, [System.Text.UTF8Encoding]::new($false))
}

# Não execute migrations enquanto outra instância do ERP estiver aberta.
if (Test-BackendHealth) {
    Start-AiService
    if (-not $NoBrowser) { Start-Process 'http://127.0.0.1:8000/' }
    exit 0
}

$databaseExists = (Test-Path $dbFile) -and ((Get-Item $dbFile).Length -gt 0)
$backupFile = $null
if ($databaseExists) {
    $backupName = 'database-before-migration-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.sqlite'
    $backupFile = Join-Path $backupDir $backupName
    Copy-Item -LiteralPath $dbFile -Destination $backupFile -Force
    foreach ($suffix in @('-wal', '-shm')) {
        $sidecar = $dbFile + $suffix
        if (Test-Path $sidecar) {
            Copy-Item -LiteralPath $sidecar -Destination ($backupFile + $suffix) -Force
        }
    }
    Get-ChildItem -LiteralPath $backupDir -Filter 'database-before-migration-*.sqlite' |
        Sort-Object LastWriteTime -Descending |
        Select-Object -Skip 10 |
        ForEach-Object {
            Remove-Item -LiteralPath $_.FullName -Force
            Remove-Item -LiteralPath ($_.FullName + '-wal') -Force -ErrorAction SilentlyContinue
            Remove-Item -LiteralPath ($_.FullName + '-shm') -Force -ErrorAction SilentlyContinue
        }
} else {
    New-Item -ItemType File -Force -Path $dbFile | Out-Null
}

$envText = Get-Content -LiteralPath $envFile -Raw
$appKeyMatch = [regex]::Match($envText, '(?m)^APP_KEY\s*=\s*"?([^"\r\n]*)"?\s*$')
$needsKey = $envWasCreated -or -not $appKeyMatch.Success -or [string]::IsNullOrWhiteSpace($appKeyMatch.Groups[1].Value)

Push-Location $backendDir
try {
    if ($needsKey) {
        & $phpExe -c $phpIni artisan key:generate --force --no-interaction
        if ($LASTEXITCODE -ne 0) {
            Stop-WithError 'Não foi possível gerar a chave de segurança da aplicação.'
        }
    }

    & $phpExe -c $phpIni artisan migrate --force --no-interaction
    if ($LASTEXITCODE -ne 0) {
        if ($backupFile -and (Test-Path $backupFile)) {
            Copy-Item -LiteralPath $backupFile -Destination $dbFile -Force
            foreach ($suffix in @('-wal', '-shm')) {
                if (Test-Path ($backupFile + $suffix)) {
                    Copy-Item -LiteralPath ($backupFile + $suffix) -Destination ($dbFile + $suffix) -Force
                } else {
                    Remove-Item -LiteralPath ($dbFile + $suffix) -Force -ErrorAction SilentlyContinue
                }
            }
        }
        Stop-WithError 'As migrations do banco falharam. O banco foi restaurado do backup anterior.'
    }

    $adminStatus = (& $phpExe -c $phpIni artisan tf-pipas:admin-exists 2>&1 | Out-String).Trim()
    if ($LASTEXITCODE -ne 0) {
        Stop-WithError 'Não foi possível verificar o usuário administrador no banco de dados.'
    }

    if ($adminStatus -notmatch '(?m)^exists
} finally {
    Pop-Location
}

# O router do PHP embutido encaminha APIs ao Laravel e entrega arquivos estáticos diretamente.
$backendArgs = '-c "' + $phpIni + '" -S 127.0.0.1:8000 -t public public/router.php'
$backendProcess = Start-Process -FilePath $phpExe -ArgumentList $backendArgs -WorkingDirectory $backendDir -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDir 'backend-out.log') -RedirectStandardError (Join-Path $logDir 'backend-error.log') -PassThru
Set-Content -Path (Join-Path $runDir 'backend.pid') -Value $backendProcess.Id -Encoding ASCII

Start-AiService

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
) {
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

# O router do PHP embutido encaminha APIs ao Laravel e entrega arquivos estáticos diretamente.
$backendArgs = '-c "' + $phpIni + '" -S 127.0.0.1:8000 -t public router.php'
$backendProcess = Start-Process -FilePath $phpExe -ArgumentList $backendArgs -WorkingDirectory $backendDir -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDir 'backend-out.log') -RedirectStandardError (Join-Path $logDir 'backend-error.log') -PassThru
Set-Content -Path (Join-Path $runDir 'backend.pid') -Value $backendProcess.Id -Encoding ASCII

Start-AiService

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
