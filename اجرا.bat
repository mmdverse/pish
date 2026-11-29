@echo off
title CAMAC PishFactor
where python >nul 2>nul
if %errorlevel%==0 (
    start http://localhost:8080
    python -m http.server 8080
    goto :eof
)
where node >nul 2>nul
if %errorlevel%==0 (
    start http://localhost:3000
    npx serve -l 3000
    goto :eof
)
echo Python ya Node.js rooye system nasb nist!
echo Lotfan Python ra az python.org nasb konid ya az noskhe online estefade konid.
pause
