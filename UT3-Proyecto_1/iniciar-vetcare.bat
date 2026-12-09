@echo off
setlocal
chcp 65001 >nul
title VetCare - Servidor Web
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] No se encontro Node.js en el PATH del sistema.
  echo Instala Node.js ^>= 20 y vuelve a intentarlo.
  pause
  exit /b 1
)

if not exist ".env" (
  echo [ERROR] No existe el archivo .env en %~dp0
  echo Copia .env.example a .env y configura tu DB_PASSWORD de MySQL.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [INFO] Instalando dependencias con npm.cmd install...
  call npm.cmd install
  if errorlevel 1 (
    echo [ERROR] Fallo la instalacion de dependencias.
    pause
    exit /b 1
  )
)

sc query MySQL80 | findstr /i "RUNNING" >nul 2>&1
if errorlevel 1 (
  echo [AVISO] El servicio MySQL80 no parece estar en ejecucion.
  echo Si la conexion falla, inicia MySQL80 desde Servicios de Windows.
  echo.
)

set "APP_PORT=3000"
for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
  if /i "%%A"=="PORT" for /f "tokens=1" %%P in ("%%B") do set "APP_PORT=%%P"
)

echo Iniciando VetCare en http://localhost:%APP_PORT% ...
echo Para detener el servidor, pulsa Ctrl+C o cierra esta ventana.
echo.

start "" /b powershell -NoProfile -WindowStyle Hidden -Command "$p = %APP_PORT%; for ($i = 0; $i -lt 30; $i++) { try { $c = New-Object Net.Sockets.TcpClient('127.0.0.1', $p); $c.Close(); Start-Process ('http://localhost:' + $p); break } catch { Start-Sleep -Milliseconds 300 } }"

node src/server.js

echo.
echo El servidor se ha detenido.
pause
