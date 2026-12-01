; TF Pipas System Windows installer
#define AppVersion "1.0.0"
#define StageDir AddBackslash(SourcePath) + "build\stage"

[Setup]
AppId={{3EABCA4B-DF0C-4CA1-9BA4-A4CB8E2E6A81}
AppName=TF Pipas System
AppVersion={#AppVersion}
AppPublisher=TF Pipas
DefaultDirName={localappdata}\Programs\TF Pipas
DefaultGroupName=TF Pipas System
UninstallDisplayName=TF Pipas System
UninstallDisplayIcon={app}\launcher\TF-Pipas.ico
OutputDir=build\output
OutputBaseFilename=TF-Pipas-Setup-x64
SetupIconFile=assets\TF-Pipas.ico
ArchitecturesAllowed=x64
ArchitecturesInstallIn64BitMode=x64
PrivilegesRequired=lowest
DisableProgramGroupPage=yes
WizardStyle=modern
Compression=lzma2/ultra64
SolidCompression=yes
Uninstallable=yes
CloseApplications=yes
RestartApplications=no

[Languages]
Name: "brazilianportuguese"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"

[Dirs]
Name: "{localappdata}\TF Pipas\data"
Name: "{localappdata}\TF Pipas\backups"
Name: "{localappdata}\TF Pipas\logs"
Name: "{localappdata}\TF Pipas\run"

[Files]
Source: "{#StageDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{userprograms}\TF Pipas System"; Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\launcher\start.ps1"""; WorkingDir: "{app}"; IconFilename: "{app}\launcher\TF-Pipas.ico"
Name: "{userprograms}\Parar TF Pipas"; Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\launcher\stop.ps1"""; WorkingDir: "{app}"
Name: "{userdesktop}\TF Pipas System"; Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\launcher\start.ps1"""; WorkingDir: "{app}"; IconFilename: "{app}\launcher\TF-Pipas.ico"; Tasks: desktopicon

[Tasks]
Name: "desktopicon"; Description: "Criar atalho na área de trabalho"; GroupDescription: "Atalhos:"; Flags: checkedonce

[Run]
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\launcher\start.ps1"""; WorkingDir: "{app}"; Description: "Iniciar o TF Pipas System"; Flags: postinstall nowait skipifsilent

[UninstallRun]
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\launcher\stop.ps1"""; WorkingDir: "{app}"; Flags: runhidden waituntilterminated

[UninstallDelete]
Type: filesandordirs; Name: "{app}"
