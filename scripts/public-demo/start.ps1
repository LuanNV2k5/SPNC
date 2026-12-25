$ErrorActionPreference = 'Stop'
$root = 'D:\SPNC'
Set-Location $root

$envFile = Join-Path $root '.env.production'
$stateDir = Join-Path $root '.cloudflared'
if (-not (Test-Path -LiteralPath $envFile)) { throw 'Missing D:\SPNC\.env.production' }
New-Item -ItemType Directory -Force -Path $stateDir | Out-Null

$cloudflared = 'C:\Program Files (x86)\cloudflared\cloudflared.exe'
if (-not (Test-Path -LiteralPath $cloudflared)) {
    $cmd = Get-Command cloudflared.exe -ErrorAction SilentlyContinue
    if ($cmd) { $cloudflared = $cmd.Source } else { throw 'cloudflared is not installed; install Cloudflare.cloudflared with winget.' }
}

$compose = @('--env-file', '.env.production', '-p', 'spnc-ui-demo', '-f', 'docker-compose.yml', '-f', 'docker-compose.public-demo.yml')
Write-Host 'Building the production web/API images and starting the demo stack...'
& docker compose @compose up -d --build
if ($LASTEXITCODE -ne 0) { throw 'Docker Compose failed; existing volumes were not removed.' }

$deadline = (Get-Date).AddMinutes(4)
$ready = $false
while ((Get-Date) -lt $deadline) {
    try {
        $response = Invoke-WebRequest -Uri 'http://127.0.0.1:38180/' -UseBasicParsing -TimeoutSec 3
        if ($response.StatusCode -eq 200) { $ready = $true; break }
    } catch { Start-Sleep -Seconds 2 }
}
if (-not $ready) { throw 'The local reverse proxy did not become healthy. The containers remain available for diagnosis.' }

Write-Host ''
Write-Host 'Starting the temporary tunnel in this window. Close it or run DUNG.bat to stop.'
Write-Host 'The public link will appear below; anyone with the link can reach the demo login.'
$tunnelArgs = @('tunnel', '--no-autoupdate', '--protocol', 'http2', '--url', 'http://127.0.0.1:38180')
# Windows PowerShell 5 turns native stderr output into error records. cloudflared
# writes normal INFO logs to stderr, so keep the script alive while streaming them.
$ErrorActionPreference = 'Continue'
& $cloudflared @tunnelArgs 2>&1 | ForEach-Object {
    $line = [string]$_
    Write-Host $line
    if ($line -match 'https://[a-z0-9-]+\.trycloudflare\.com') {
        [IO.File]::WriteAllText((Join-Path $stateDir 'public-url.txt'), $Matches[0], [Text.Encoding]::ASCII)
        Write-Host "Public demo link: $($Matches[0])"
    }
}
if ($LASTEXITCODE -ne 0) { throw 'cloudflared exited with an error; the local demo remains running.' }
