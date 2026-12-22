@echo off
rem ec-feature, from this folder. With the folder on your PATH, "ec-feature check"
rem works anywhere. Node.js is taken from PATH alone, never from the folder you are in.
setlocal
set "EC_NODE="
for %%N in (node.exe) do set "EC_NODE=%%~$PATH:N"
if not defined EC_NODE (
  echo Node.js is not installed, or not on PATH. Get it from https://nodejs.org, then open a new terminal.
  exit /b 1
)
"%EC_NODE%" "%~dp0bin\ec-feature.js" %*
exit /b %ERRORLEVEL%
