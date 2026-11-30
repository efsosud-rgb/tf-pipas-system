@echo off
setlocal enabledelayedexpansion
rem ============================================================
rem  TF Pipas - Restaurar backup do banco de dados (SQLite)
rem  USO:
rem    restaurar-backup.bat             -> restaura o backup mais recente
rem    restaurar-backup.bat ARQUIVO     -> restaura um .sqlite especifico
rem  ANTES DE RODAR: feche o sistema (janela "TF Pipas - Backend")
rem  e o Chrome do sistema. O banco atual e preservado em
rem  backend\database\database-antes-da-restauracao-<data>.sqlite
rem ============================================================
set "ROOT=%~dp0.."
set "DB=%ROOT%\backend\database\database.sqlite"
set "BACKUP_DIR=D:\Backups-TF-Pipas"

if "%~1"=="" (
  rem pega o backup mais recente database-*.sqlite
  for /f "delims=" %%i in ('dir /b /a-d /o-d "%BACKUP_DIR%\database-*.sqlite" 2^>nul') do (
    set "SRC=%BACKUP_DIR%\%%i"
    goto :found
  )
  echo [restaurar] ERRO: nenhum backup database-*.sqlite em %BACKUP_DIR%
  echo              Ajuste BACKUP_DIR dentro deste arquivo.
  exit /b 1
) else (
  set "SRC=%~1"
)

:found
if not exist "%SRC%" (
  echo [restaurar] ERRO: arquivo nao encontrado: %SRC%
  exit /b 1
)

echo Banco atual:  %DB%
echo Origem:       %SRC%
echo.
echo ATENCAO: os dados atuais serao SUBSTITUIDOS pelos do backup.
set /p CONFIRMA="Digite RESTAURAR para confirmar: "
if /i not "%CONFIRMA%"=="RESTAURAR" (
  echo Operacao cancelada. Nada foi alterado.
  exit /b 0
)

rem 1) preserva o banco atual antes de sobrescrever
if exist "%DB%" (
  for /f "tokens=*" %%i in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd-HHmmss"') do set "STAMP=%%i"
  copy /Y "%DB%" "%ROOT%\backend\database\database-antes-da-restauracao-!STAMP!.sqlite" >nul
  echo [restaurar] Banco atual preservado em database-antes-da-restauracao-!STAMP!.sqlite
)

rem 2) copia o backup por cima
copy /Y "%SRC%" "%DB%" >nul || (
  echo [restaurar] ERRO ao copiar. O banco preservado continua intacto.
  exit /b 1
)
echo [restaurar] OK. Agora abra o sistema novamente (Iniciar-TF-Pipas.bat).
exit /b 0
