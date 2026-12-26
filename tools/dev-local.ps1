# Jalankan lingkungan dev lokal: MySQL (Laragon) + PHP API + Vite.
# Pakai:  powershell -ExecutionPolicy Bypass -File tools\dev-local.ps1          (nyalakan)
#         powershell -ExecutionPolicy Bypass -File tools\dev-local.ps1 -Stop    (matikan)
# Semua berjalan lokal; tidak menyentuh DB atau situs produksi.
param([switch]$Stop)

$ErrorActionPreference = 'Stop'
$root    = Split-Path -Parent $PSScriptRoot
$tmp     = Join-Path $root 'tmp'
$pidFile = Join-Path $tmp 'dev-local.pids.json'
$mysqlBase = 'C:\laragon\bin\mysql\mysql-8.4.3-winx64'
$mysqlData = 'C:\laragon\data\mysql-8.4'
$dbName  = 'drac_local'
$ports   = @{ mysql = 3306; php = 8000; vite = 5173 }

New-Item -ItemType Directory -Force $tmp | Out-Null

function Test-Port([int]$Port) {
  [bool](Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue)
}

function Wait-Port([int]$Port, [int]$Seconds = 30) {
  for ($i = 0; $i -lt $Seconds; $i++) {
    if (Test-Port $Port) { return $true }
    Start-Sleep 1
  }
  return $false
}

if ($Stop) {
  if (-not (Test-Path $pidFile)) { Write-Host 'Tidak ada proses tercatat.'; exit 0 }
  $pids = Get-Content $pidFile -Raw | ConvertFrom-Json
  foreach ($name in 'vite', 'php', 'mysql') {
    $id = $pids.$name
    if ($id -and (Get-Process -Id $id -ErrorAction SilentlyContinue)) {
      # taskkill /T ikut mematikan proses anak (npm -> node).
      & taskkill.exe /PID $id /T /F | Out-Null
      Write-Host "Dihentikan: $name (PID $id)"
    }
  }
  Remove-Item $pidFile -Force
  exit 0
}

$started = @{}
if (Test-Path $pidFile) {
  $old = Get-Content $pidFile -Raw | ConvertFrom-Json
  foreach ($p in $old.PSObject.Properties) { $started[$p.Name] = $p.Value }
}

# 1. MySQL
if (Test-Port $ports.mysql) {
  Write-Host 'MySQL sudah jalan.'
} else {
  $p = Start-Process "$mysqlBase\bin\mysqld.exe" `
    -ArgumentList "--basedir=$mysqlBase", "--datadir=$mysqlData", "--port=$($ports.mysql)", '--bind-address=127.0.0.1' `
    -WindowStyle Hidden -RedirectStandardError (Join-Path $tmp 'mysqld.log') -PassThru
  if (-not (Wait-Port $ports.mysql)) { throw 'MySQL tidak naik. Lihat tmp\mysqld.log' }
  $started.mysql = $p.Id
  Write-Host "MySQL jalan (PID $($p.Id))."
}
& "$mysqlBase\bin\mysql.exe" -uroot -e "CREATE DATABASE IF NOT EXISTS $dbName CHARACTER SET utf8mb4;"

# 2. Router lokal untuk `php -S` (pengganti api/.htaccess). Dibuat bila belum ada.
$router = Join-Path $tmp 'dev-router.php'
if (-not (Test-Path $router)) {
  @'
<?php
// Router lokal untuk `php -S` menggantikan .htaccess produksi. Hanya untuk dev.
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if (strpos($path, '/api/') === 0) {
    $route = substr($path, 5);
    $file = __DIR__ . '/../api/' . $route;
    if ($route !== '' && is_file($file) && substr($file, -4) === '.php') { return false; }
    $_GET['route'] = $route;
    chdir(__DIR__ . '/../api');
    require __DIR__ . '/../api/index.php';
    return true;
}
return false;
'@ | Set-Content -Encoding utf8 $router
}

# 3. PHP API
if (Test-Port $ports.php) {
  Write-Host 'PHP API sudah jalan.'
} else {
  $env:DRAC_DB_HOST = '127.0.0.1'; $env:DRAC_DB_NAME = $dbName
  $env:DRAC_DB_USER = 'root';      $env:DRAC_DB_PASS = ''
  $p = Start-Process php -ArgumentList '-S', "localhost:$($ports.php)", '-t', $root, $router `
    -WindowStyle Hidden -RedirectStandardError (Join-Path $tmp 'php-err.log') -PassThru
  if (-not (Wait-Port $ports.php 15)) { throw 'PHP tidak naik. Lihat tmp\php-err.log' }
  $started.php = $p.Id
  Write-Host "PHP API jalan (PID $($p.Id))."
}

# 4. Vite
if (Test-Port $ports.vite) {
  Write-Host 'Vite sudah jalan.'
} else {
  $env:VITE_API_URL = "http://localhost:$($ports.php)/api"
  $p = Start-Process npm.cmd -ArgumentList 'run', 'dev' -WorkingDirectory $root `
    -WindowStyle Hidden -RedirectStandardOutput (Join-Path $tmp 'vite-out.log') -PassThru
  if (-not (Wait-Port $ports.vite 30)) { throw 'Vite tidak naik. Lihat tmp\vite-out.log' }
  $started.vite = $p.Id
  Write-Host "Vite jalan (PID $($p.Id))."
}

$started | ConvertTo-Json | Set-Content -Encoding utf8 $pidFile
Write-Host "`nSiap: http://localhost:$($ports.vite)   (login: admin / local123)"
