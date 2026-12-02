@echo off
setlocal
set "OLLAMA_ORIGINS=*"

powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter 'Name LIKE ''python%%''' | Where-Object { $_.CommandLine -match 'hotkey_enhancer\.py' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"

powershell -NoProfile -Command "try { Invoke-WebRequest -Uri 'http://localhost:11434/api/tags' -UseBasicParsing -TimeoutSec 2 | Out-Null; exit 0 } catch { exit 1 }"
if errorlevel 1 (
  if exist "%LOCALAPPDATA%\Programs\Ollama\ollama app.exe" (
    start "" "%LOCALAPPDATA%\Programs\Ollama\ollama app.exe"
    timeout /t 3 /nobreak >nul
  )
)

where pythonw >nul 2>nul
if %errorlevel%==0 (
  start "" pythonw "%~dp0hotkey_enhancer.py"
) else (
  start "" python "%~dp0hotkey_enhancer.py"
)
