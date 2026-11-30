@echo off
rem ============================================================
rem  TF Pipas - Inicia o sistema no PC da loja
rem  1) Sobe o backend Laravel (porta 8000) em janela minimizada
rem  2) Abre o Google Chrome como APP em http://localhost:8000
rem  Para a loja inteira ver, use http://IP-DO-PC:8000 nos outros PCs.
rem  Coloque um atalho deste arquivo em shell:startup para ligar sozinho.
rem ============================================================
cd /d "%~dp0..\backend"
start "TF Pipas - Backend (nao feche esta janela)" /min php artisan serve --host=0.0.0.0 --port=8000
rem espera o backend responder (ate 30s)
set "tries=0"
:wait
timeout /t 2 /nobreak >nul
set /a tries+=1
powershell -NoProfile -Command "try { (Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 http://localhost:8000/api/health).StatusCode } catch { exit 1 }" >nul 2>&1
if errorlevel 1 if %tries% lss 15 goto wait
start "" "http://localhost:8000"
exit /b 0
