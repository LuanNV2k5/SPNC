$ErrorActionPreference = 'Stop'
$root = 'D:\SPNC'
Set-Location $root
$stateDir = Join-Path $root '.cloudflared'
$tunnels = Get-CimInstance Win32_Process -Filter "Name = 'cloudflared.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -like '*--url http://127.0.0.1:38180*' }
foreach ($tunnelProc in $tunnels) {
    Stop-Process -Id $tunnelProc.ProcessId -Force
    Write-Host 'Cloudflare Tunnel for the SPNC demo stopped.'
}

if (Test-Path -LiteralPath (Join-Path $root '.env.production')) {
    & docker compose --env-file .env.production -p spnc-ui-demo -f docker-compose.yml -f docker-compose.public-demo.yml down
    if ($LASTEXITCODE -ne 0) { throw 'Compose stop reported an error. Volumes were not removed.' }
}
Write-Host 'Demo containers stopped. Database and object-storage volumes were preserved.'
