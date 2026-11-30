@echo off
setlocal enabledelayedexpansion
chcp 65001 >nul
rem ============================================================
rem  TF PIPAS - Instalador guiado para o PC da loja (Windows)
rem  Extraia o TF-Pipas-cloud-deploy.zip em C:\tf-pipas e rode
rem  este arquivo (duplo clique). Ele faz TUDO: backend Laravel,
rem  banco SQLite, migracoes, atalho no desktop e inicializacao.
rem  Nao precisa de Node.js se o frontend veio pre-compilado.
rem  Requisitos: Windows 10/11 + Laragon (PHP + Composer).
rem  https://laragon.org/download/
rem ============================================================
set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"
set "LOG=%ROOT%\deploy\instalacao.log"
if exist "%ROOT%\deploy" (echo ====== Instalacao em %DATE% %TIME% ====== > "%LOG%") else (mkdir "%ROOT%\deploy" & echo ====== Instalacao em %DATE% %TIME% ====== > "%LOG%")

echo.
echo  ==========================================
echo   TF PIPAS - Instalador do PC da Loja
echo  ==========================================
echo.

rem ---------- 1) Estamos na pasta certa? ----------
if not exist "%ROOT%\backend\artisan" (
  echo [ERRO] Rode este instalador na RAIZ da pasta extraida (onde fica a pasta "backend").
  echo        Ex.: C:\tf-pipas\Instalar-TF-Pipas.bat
  pause & exit /b 1
)

rem ---------- 2) Localizar PHP ----------
set "PHP="
where php >nul 2>&1 && set "PHP=php"
if not defined PHP (
  for /d %%d in ("C:\laragon\bin\php\*") do if exist "%%d\php.exe" set "PHP=%%d\php.exe"
)
if not defined PHP (
  echo [ERRO] PHP nao encontrado.
  echo        Instale o Laragon primeiro: https://laragon.org/download/
  echo        Depois rode este instalador de novo.
  pause & exit /b 1
)
echo [1/8] PHP encontrado: %PHP%
echo [1/8] PHP: %PHP% >> "%LOG%"

rem ---------- 3) Localizar Composer ----------
set "COMPOSER="
where composer >nul 2>&1 && set "COMPOSER=composer"
if not defined COMPOSER if exist "C:\laragon\bin\composer\composer.bat" set "COMPOSER=C:\laragon\bin\composer\composer.bat"
if not defined COMPOSER (
  echo [ERRO] Composer nao encontrado - o Laragon esta completo?
  echo        Baixe a versao "Full" em https://laragon.org/download/ e rode de novo.
  pause & exit /b 1
)
echo [2/8] Composer encontrado.

rem ---------- 4) Backend: .env + dependencias + APP_KEY ----------
cd /d "%ROOT%\backend"
if not exist ".env" copy ".env.example" ".env" >> "%LOG%" 2>&1
powershell -NoProfile -Command "(Get-Content .env) -replace '^APP_NAME=.*','APP_NAME=\"TF Pipas\"' -replace '^APP_ENV=.*','APP_ENV=production' -replace '^APP_DEBUG=.*','APP_DEBUG=false' -replace '^APP_URL=.*','APP_URL=http://localhost:8000' | Set-Content .env" >> "%LOG%" 2>&1
echo [3/8] Instalando o backend (composer install) - pode demorar alguns minutos...
call "%COMPOSER%" install --no-dev >> "%LOG%" 2>&1 || goto :erro
findstr /b /c:"APP_KEY=base64:" .env >nul 2>&1
if errorlevel 1 (
  "%PHP%" artisan key:generate >> "%LOG%" 2>&1 || goto :erro
  echo [4/8] APP_KEY gerada.
) else (
  echo [4/8] APP_KEY ja existia - mantida (dados criptografados preservados).
)

rem ---------- 5) Banco de dados SQLite + migracoes ----------
if not exist "database\database.sqlite" type nul > "database\database.sqlite"
"%PHP%" artisan migrate --force >> "%LOG%" 2>&1 || goto :erro
"%PHP%" artisan config:clear >> "%LOG%" 2>&1
echo [5/8] Banco criado e migracoes aplicadas.

rem ---------- 6) Frontend (pula se veio pre-compilado no ZIP) ----------
set "NEED_NPM=1"
if exist "%ROOT%\frontend\dist\index.html" set "NEED_NPM=0"
if "%NEED_NPM%"=="1" (
  where npm >nul 2>&1 || (
    echo [ERRO] Node.js nao encontrado: https://nodejs.org ^(baixe a versao LTS^)
    echo        Instale e rode este instalador de novo.
    pause & exit /b 1
  )
  cd /d "%ROOT%\frontend"
  echo [6/8] Frontend nao veio pre-compilado - compilando agora...
  call npm ci >> "%LOG%" 2>&1 || goto :erro
  call npm run build >> "%LOG%" 2>&1 || goto :erro
) else (
  echo [6/8] Frontend pre-compilado encontrado - build pulado.
)
cd /d "%ROOT%"
xcopy /E /I /Y "%ROOT%\frontend\dist\*" "%ROOT%\backend\public\" >nul 2>&1
echo      Frontend copiado para o servidor.

rem ---------- 7) Atalho no Desktop + inicializacao com o Windows ----------
call "%ROOT%\deploy\Criar-Atalho-TF-Pipas.bat" >> "%LOG%" 2>&1
powershell -NoProfile -Command "$w=New-Object -ComObject WScript.Shell; $s=$w.CreateShortcut([Environment]::GetFolderPath('Startup')+'\TF Pipas - Iniciar.lnk'); $s.TargetPath='%ROOT%\deploy\Iniciar-TF-Pipas.bat'; $s.WorkingDirectory='%ROOT%\deploy'; $s.Save()" >> "%LOG%" 2>&1
echo [7/8] Atalho criado no desktop e na inicializacao do Windows.

rem ---------- 8) Subir o servidor e conferir ----------
cd /d "%ROOT%\backend"
powershell -NoProfile -Command "if (Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue) { exit 0 } else { exit 1 }" >nul 2>&1
if not errorlevel 1 (
  echo [8/8] Backend ja estava rodando na porta 8000 - mantido.
) else (
  start "TF Pipas - Backend" /min cmd /c "\"%PHP%\" artisan serve --host=0.0.0.0 --port=8000"
  timeout /t 5 /nobreak >nul
  echo [8/8] Backend iniciado.
)
powershell -NoProfile -Command "try { $r=(Invoke-WebRequest -UseBasicParsing -TimeoutSec 4 http://localhost:8000/api/health).Content; 'FALHA: inesperada' | Out-Null; Write-Host ('Saude da API: ' + $r) } catch { Write-Host 'ATENCAO: /api/health nao respondeu ainda. Veja o log ou aguarde 10s e acesse http://localhost:8000/api/health' }"

echo.
echo  ==========================================
echo   TF PIPAS INSTALADO COM SUCESSO!
echo  ==========================================
echo   1) Abra:  http://localhost:8000
echo   2) Na primeira vez, crie o ADMINISTRADOR (nome + senha).
echo   3) Cadastre o catalogo em Produtos ^& Pricing.
echo   4) O sistema abre sozinho quando o PC liga.
echo   Log da instalacao: %LOG%
echo  ==========================================
echo.
pause
exit /b 0

:erro
echo.
echo  ==========================================
echo   ERRO NA INSTALACAO
echo  ==========================================
echo   Veja o log: %LOG%
echo   Me mande o trecho final do log que eu te ajudo.
echo  ==========================================
echo.
pause
exit /b 1
