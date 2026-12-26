@echo off
setlocal DisableDelayedExpansion
set "root=%USERPROFILE%\.codex"
if defined CODEX_HOME set "root=%CODEX_HOME%"
set "dest=%root%\pets\lulu-starlight"
if not exist "%~dp0lulu-starlight\spritesheet.webp" goto fail
if not exist "%~dp0lulu-starlight\pet.json" goto fail
if exist "%dest%" (
 echo Lulu Starlight is already present. No files were changed.
 pause
 exit /b 0
)
mkdir "%dest%" || goto fail
copy /b "%~dp0lulu-starlight\spritesheet.webp" "%dest%\spritesheet.webp" >nul || goto fail
copy /b "%~dp0lulu-starlight\pet.json" "%dest%\pet.json" >nul || goto fail
echo Installed. Select Lulu Starlight in Codex Settings - Pets.
pause
exit /b 0
:fail
echo Install failed. Extract the full ZIP first or copy lulu-starlight manually.
pause
exit /b 1
