# Creates a desktop shortcut that starts the built app without a console.
# Keep this file in UTF-8 with BOM: otherwise Windows PowerShell breaks the Ukrainian name.
param(
  # GetFolderPath also finds a desktop that lives in OneDrive. Tests pass a temporary folder.
  [string]$Folder = [Environment]::GetFolderPath('Desktop')
)
$ErrorActionPreference = 'Stop'

$project = Split-Path -Parent $PSScriptRoot
$electron = Join-Path $project 'node_modules\electron\dist\electron.exe'
if (-not (Test-Path -LiteralPath $electron)) { throw "Electron is not installed. Run: npm install" }

$path = Join-Path $Folder 'Місто з диска.lnk'
# WScript.Shell knows only the letters of the system code page, and an English Windows has no Ukrainian ones.
# So it saves the shortcut under a plain name, and Move-Item gives it the real one.
$draft = Join-Path ([IO.Path]::GetTempPath()) "folderburg-$PID.lnk"
$shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($draft)
$shortcut.TargetPath = $electron
$shortcut.Arguments = "`"$project`""
$shortcut.WorkingDirectory = $project
$shortcut.Save()
Move-Item -LiteralPath $draft -Destination $path -Force
Write-Output "Shortcut created: $path"
