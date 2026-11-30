@echo off
rem ============================================================
rem  TF Pipas - Cria atalho na Area de Trabalho para o sistema
rem  Usa o Chrome em modo --app (abre como um programa da loja).
rem  Uso: clique duplo neste arquivo. (Edite a URL abaixo se precisar.)
rem ============================================================
set "APP_URL=http://localhost:8000"
set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" (
  echo Chrome nao encontrado em "%CHROME%". Instale o Google Chrome e rode de novo.
  pause
  exit /b 1
)
set "VBS=%TEMP%\tf-pipas-atalho.vbs"
(
  echo Set oWS = WScript.CreateObject("WScript.Shell"^)
  echo sLinkFile = oWS.SpecialFolders("Desktop"^) & "\TF Pipas - Gestão da Loja.lnk"
  echo Set oLink = oWS.CreateShortcut(sLinkFile^)
  echo oLink.TargetPath = "%CHROME%"
  echo oLink.Arguments = "--app=%APP_URL%"
  echo oLink.Description = "TF Pipas - Gestão da Loja"
  echo oLink.WorkingDirectory = oWS.SpecialFolders("Desktop"^)
  echo oLink.Save
) > "%VBS%"
cscript //nologo "%VBS%"
del /q "%VBS%" >nul 2>&1
echo Atalho criado na Area de Trabalho: TF Pipas - Gestão da Loja
pause
