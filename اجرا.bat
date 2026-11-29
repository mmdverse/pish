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
start http://localhost:8080
powershell -NoProfile -ExecutionPolicy Bypass -Command "$l = New-Object System.Net.HttpListener; $l.Prefixes.Add('http://localhost:8080/'); $l.Start(); Write-Host 'CAMAC Server running at http://localhost:8080/'; while ($l.IsListening) { $c = $l.GetContext(); $p = $c.Request.Url.LocalPath.TrimStart('/'); if ($p -eq '') { $p = 'index.html' }; $f = Join-Path (Get-Location) $p; if (Test-Path $f -PathType Leaf) { $ext = [IO.Path]::GetExtension($f); $mime = switch ($ext) { '.html' {'text/html; charset=utf-8'} '.js' {'application/javascript; charset=utf-8'} '.mjs' {'application/javascript; charset=utf-8'} '.css' {'text/css; charset=utf-8'} '.json' {'application/json; charset=utf-8'} '.png' {'image/png'} '.jpg' {'image/jpeg'} '.webp' {'image/webp'} '.svg' {'image/svg+xml'} default {'application/octet-stream'} }; $c.Response.ContentType = $mime; $b = [IO.File]::ReadAllBytes($f); $c.Response.ContentLength64 = $b.Length; $c.Response.OutputStream.Write($b, 0, $b.Length) } else { $c.Response.StatusCode = 404 }; $c.Response.Close() }"
