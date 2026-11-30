@echo off
setlocal enabledelayedexpansion
rem ============================================================
rem  TF Pipas - Backup diario do banco de dados (SQLite)
rem  Copia backend\database\database.sqlite para a pasta de backup
rem  com data/hora no nome e apaga backups mais velhos que KEEP_DAYS.
rem  Edite DEST_DIR abaixo para uma pasta em OUTRO disco ou no pendrive.
rem ============================================================
set "SRC=%~dp0..\backend\database\database.sqlite"
set "DEST_DIR=D:\Backups-TF-Pipas"
set "KEEP_DAYS=30"

if not exist "%SRC%" (
  echo [backup] ERRO: banco nao encontrado em %SRC%
  echo            Ajuste o caminho SRC dentro deste arquivo.
  exit /b 1
)
if not exist "%DEST_DIR%" mkdir "%DEST_DIR%"

for /f "tokens=*" %%i in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd-HHmmss"') do set "STAMP=%%i"
copy /Y "%SRC%" "%DEST_DIR%\database-%STAMP%.sqlite" >nul
if not errorlevel 1 (
  echo [backup] OK: %DEST_DIR%\database-%STAMP%.sqlite
) else (
  echo [backup] ERRO ao copiar o banco
  exit /b 1
)
del /f /q "%DEST_DIR%\backup-old.log" >nul 2>&1
rem apaga backups mais velhos que KEEP_DAYS dias
forfiles /p "%DEST_DIR%" /m "database-*.sqlite" /d -%KEEP_DAYS% /c "cmd /c del /q @path" >nul 2>&1
exit /b 0
