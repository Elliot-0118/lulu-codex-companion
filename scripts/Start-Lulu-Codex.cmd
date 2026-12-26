@echo off
setlocal DisableDelayedExpansion
if not exist "%~dp0Lulu.exe" (
 echo Extract the complete Lulu folder first.
 pause
 exit /b 1
)
start "" "%~dp0Lulu.exe"
start "" "%SystemRoot%\explorer.exe" "shell:AppsFolder\OpenAI.Codex_2p2nqsd0c76g0!App"
exit /b 0
