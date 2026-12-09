@echo off
setlocal
set "XENO_DOWNLOAD_SCRIPT=%~dp0download.mjs"
set "XENO_BUNDLED_NODE=%ProgramFiles%\WindowsApps\OpenAI.CodexPrimaryRuntime.v26-1123-915-0_26.1123.915.0_x64__3k8sg7r9htsxt\dependencies\node\bin\node.exe"
if exist "%XENO_BUNDLED_NODE%" (
    "%XENO_BUNDLED_NODE%" "%XENO_DOWNLOAD_SCRIPT%" %*
) else (
    "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -Command "$nodeExe = Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime*' -ErrorAction SilentlyContinue | Sort-Object Version -Descending | ForEach-Object { Join-Path $_.InstallLocation 'dependencies\node\bin\node.exe' } | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1; if (-not $nodeExe) { $nodeExe = (Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue).Source }; if (-not $nodeExe) { Write-Error 'Node executable not found.'; exit 1 }; & $nodeExe $env:XENO_DOWNLOAD_SCRIPT; exit $LASTEXITCODE"
)
if errorlevel 1 pause
