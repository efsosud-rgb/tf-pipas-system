@echo off
setlocal enabledelayedexpansion
rem ============================================================
rem  TF Pipas - Atualizacao automatica (git pull + rebuild + restart)
rem  Roda agendado pelo Windows (a cada 5 min). So aplica algo
rem  quando EXISTE commit novo na branch publicada no GitHub.
rem  Log em: deploy\atualizacao.log
rem ============================================================
set "BRANCH=arena/d3cdbd60-tf-pipas-system"
set "ROOT=%~dp0.."
cd /d "%ROOT%"
set "LOG=%~dp0atualizacao.log"

echo ====== %DATE% %TIME% ====== >> "%LOG%"

git fetch origin %BRANCH% >> "%LOG%" 2>&1
for /f "tokens=*" %%i in ('git rev-parse HEAD') do set "LOCAL=%%i"
for /f "tokens=*" %%i in ('git rev-parse origin/%BRANCH%') do set "REMOTE=%%i"
echo local=%LOCAL% remoto=%REMOTE% >> "%LOG%"

if "%LOCAL%"=="%REMOTE%" (
  echo Sem novidades. Nada a fazer. >> "%LOG%"
  exit /b 0
)

echo Nova versao encontrada no GitHub. Atualizando... >> "%LOG%"
rem backup de seguranca ANTES de qualquer mudanca
if exist "backend\database\database.sqlite" (
  if not exist "D:\Backups-TF-Pipas" mkdir "D:\Backups-TF-Pipas"
  for /f "tokens=*" %%i in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd-HHmmss"') do set "STAMP=%%i"
  copy /Y "backend\database\database.sqlite" "D:\Backups-TF-Pipas\database-antes-update-!STAMP!.sqlite" >> "%LOG%" 2>&1
)
git pull --ff-only origin %BRANCH% >> "%LOG%" 2>&1 || (
  echo ERRO no git pull - confira o log e me mande esta mensagem. >> "%LOG%"
  exit /b 1
)

cd backend
composer install --no-dev >> "%LOG%" 2>&1 || goto :erro
php artisan migrate --force >> "%LOG%" 2>&1 || goto :erro
php artisan config:clear >> "%LOG%" 2>&1
cd ..\frontend
call npm ci >> "%LOG%" 2>&1 || goto :erro
set "VITE_API_URL="
set "VITE_AI_URL="
call npm run build >> "%LOG%" 2>&1 || goto :erro
call xcopy /E /I /Y dist\* ..\backend\public\ >> "%LOG%"

rem reinicia o backend (janela minimizada sobe de novo sozinha)
taskkill /F /FI "WINDOWTITLE eq TF Pipas - Backend*" >> "%LOG%" 2>&1
powershell -NoProfile -Command "Start-Process -WindowStyle Minimized -FilePath 'cmd.exe' -ArgumentList '/c php artisan serve --host=0.0.0.0 --port=8000' -WorkingDirectory '%ROOT%\backend'"
echo Atualizado e backend reiniciado com sucesso. >> "%LOG%"
exit /b 0

:erro
echo ERRO durante a atualizacao - veja as linhas acima. >> "%LOG%"
exit /b 1
