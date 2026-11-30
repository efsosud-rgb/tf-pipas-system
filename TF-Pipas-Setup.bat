@echo off
setlocal
chcp 65001 >nul
title TF Pipas - Instalador
powershell -NoProfile -ExecutionPolicy Bypass -Command "$s=[IO.File]::ReadAllText('%~f0'); $i=$s.LastIndexOf("`n# ===PAYLOAD==="); if($i -lt 0){ Write-Host 'ERRO: arquivo corrompido (payload ausente). Baixe de novo.'; exit 1 }; Invoke-Expression $s.Substring($i+1)"
set RC=%ERRORLEVEL%
echo.
pause
exit /b %RC%
# ===PAYLOAD===
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}

Write-Host ''
Write-Host '  =========================================='
Write-Host '   TF PIPAS - Instalador da Loja'
Write-Host '  =========================================='
Write-Host ''

$dest      = 'C:\tf-pipas'
$zipUrl    = 'https://codeload.github.com/efsosud-rgb/tf-pipas-system/zip/refs/heads/arena/d3cdbd60-tf-pipas-system'
$zip       = Join-Path $env:TEMP 'tf-pipas-codigo.zip'
$tmpEx     = Join-Path $env:TEMP 'tf-pipas-extracao'

# ---------- 1) Pre-requisitos: Laragon (PHP) e Node ----------
$phpOk = (Get-Command php -ErrorAction SilentlyContinue) -ne $null
if (-not $phpOk) {
  if (Get-ChildItem 'C:\laragon\bin\php\*\php.exe' -ErrorAction SilentlyContinue) { $phpOk = $true }
}
$nodeOk = (Get-Command npm -ErrorAction SilentlyContinue) -ne $null
if (-not $phpOk -or -not $nodeOk) {
  Write-Host '  FALTA INSTALAR (tudo gratis):'
  if (-not $phpOk)   { Write-Host '   - Laragon (PHP + Composer):  https://laragon.org/download/' }
  if (-not $nodeOk)  { Write-Host '   - Node.js LTS:               https://nodejs.org' }
  Write-Host ''
  Write-Host '  O navegador vai abrir os downloads. Instale e rode este arquivo de novo.'
  if (-not $phpOk)  { Start-Process 'https://laragon.org/download/' }
  if (-not $nodeOk) { Start-Process 'https://nodejs.org/en/download' }
  exit 5
}
Write-Host '[1/5] Pre-requisitos OK (PHP e Node encontrados).'

# ---------- 2) Internet ----------
try {
  Invoke-WebRequest -Uri 'https://codeload.github.com' -UseBasicParsing -Method Head -TimeoutSec 10 | Out-Null
} catch {
  Write-Host '[ERRO] Sem internet (ou GitHub bloqueado). Conecte o PC a internet e rode de novo.'
  exit 2
}

# ---------- 3) Protege o banco se ja houver instalacao ----------
$sqlite = Join-Path $dest 'backend\database\database.sqlite'
if (Test-Path $sqlite) {
  $bakDir = 'C:\Backups-TF-Pipas'
  if (Test-Path 'D:\') { $bakDir = 'D:\Backups-TF-Pipas' }
  New-Item -ItemType Directory -Force -Path $bakDir | Out-Null
  $stamp = Get-Date -Format 'yyyy-MM-dd-HHmmss'
  Copy-Item $sqlite (Join-Path $bakDir "database-antes-instalacao-$stamp.sqlite") -Force
  Write-Host "[OK] Banco existente protegido em: $bakDir"
}

# ---------- 4) Baixar e extrair o sistema ----------
Write-Host '[2/5] Baixando o TF Pipas do GitHub...'
curl.exe -L --fail --retry 3 -o $zip $zipUrl
if ($LASTEXITCODE -ne 0) { Write-Host '[ERRO] Falha no download. Verifique a internet.'; exit 3 }

Write-Host '[3/5] Extraindo para C:\tf-pipas ...'
Remove-Item -Recurse -Force $tmpEx -ErrorAction SilentlyContinue
Expand-Archive -Path $zip -DestinationPath $tmpEx -Force
$inner = Get-ChildItem -Path $tmpEx -Directory | Select-Object -First 1
if (-not $inner) { Write-Host '[ERRO] O zip baixado esta invalido.'; exit 4 }
New-Item -ItemType Directory -Force -Path $dest | Out-Null
robocopy $inner.FullName $dest /E /NFL /NDL /NJH /NJS | Out-Null
if ($LASTEXITCODE -ge 8) { Write-Host "[ERRO] Falha ao copiar arquivos (robocopy $LASTEXITCODE)."; exit 6 }
# /E sem /MIR: o .env e o database.sqlite locais NUNCA sao apagados.

# ---------- 5) Instalar (backend, banco, atalhos, inicializacao) ----------
Write-Host '[4/5] Instalando o sistema (pode demorar alguns minutos)...'
cmd /c 'C:\tf-pipas\deploy\Instalar-TF-Pipas.bat'
$rc = $LASTEXITCODE

Remove-Item -Recurse -Force $tmpEx -ErrorAction SilentlyContinue
Remove-Item $zip -Force -ErrorAction SilentlyContinue

Write-Host '[5/5] Pronto.'
exit $rc
