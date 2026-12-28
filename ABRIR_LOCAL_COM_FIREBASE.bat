@echo off
title Grimorio RPG — Servidor Local (Sincronizado com Firebase)
echo.
echo ============================================================
echo   GRIMORIO RPG — SERVIDOR LOCAL (CONECTADO AO FIREBASE)
echo ============================================================
echo   Abrindo http://localhost:8080/index.html no navegador...
echo   Mantenha esta janela aberta enquanto testa o site.
echo   Feche esta janela ou aperte Ctrl+C para encerrar.
echo ============================================================
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0_local_server.ps1"
pause
