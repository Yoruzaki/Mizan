# Run in a separate Windows PowerShell process for the restricted local pilot.
param(
    [ValidateSet('Prepare','Start','Stop','Status')][string]$Action = 'Status',
    [string]$Domain = 'pilot.invalid',
    [string]$NewDomain = 'mohami40.com',
    [string]$PgBin = 'C:\Program Files\PostgreSQL\16\bin'
)
$ErrorActionPreference = 'Stop'
$base = Join-Path $env:LOCALAPPDATA 'MizanPilot'
$root = Split-Path -Parent $PSScriptRoot
$backend = Join-Path $root 'backend'
$data = Join-Path $base 'data'
$port = 55439
$apiPort = 3186
$newApiPort = 3187
$keyFile = Join-Path $base 'keys.local'
$adminFile = Join-Path $base 'db-owner.local'
$accountFile = Join-Path $base 'accounts.local'
$pg = Join-Path $PgBin 'pg_ctl.exe'
$node = (Get-Command node.exe).Source
function Assert-Exit([string]$Step) {
    if ($LASTEXITCODE -ne 0) { throw "$Step failed ($LASTEXITCODE)" }
}
function New-PilotSecret {
    $secret = New-Object byte[] 48
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($secret) } finally { $rng.Dispose() }
    return [BitConverter]::ToString($secret).Replace('-','').ToLowerInvariant()
}
function Get-PilotProcess([string]$Name) {
    $file = Join-Path $base "$Name.pid"
    if (!(Test-Path -LiteralPath $file)) { return }
    $saved = Get-Content -LiteralPath $file -Raw | ConvertFrom-Json
    $process = Get-Process -Id $saved.Id -ErrorAction SilentlyContinue
    if ($process -and $process.StartTime.ToUniversalTime().Ticks.ToString() -eq $saved.Started) { return $process }
}
function Save-PilotProcess($Process,[string]$Name) {
    @{ Id=$Process.Id; Started=$Process.StartTime.ToUniversalTime().Ticks.ToString() } |
      ConvertTo-Json | Set-Content -LiteralPath (Join-Path $base "$Name.pid") -Encoding Ascii
}
function Test-PilotDatabase {
    if (!(Test-Path -LiteralPath (Join-Path $data 'PG_VERSION'))) { return $false }
    & $pg status -D $data *> $null
    return $LASTEXITCODE -eq 0
}
if ($Action -eq 'Status') {
    [pscustomobject]@{ Database=(Test-PilotDatabase); Application=[bool](Get-PilotProcess 'app'); NewApplication=[bool](Get-PilotProcess 'app-new'); Tunnel=[bool](Get-PilotProcess 'tunnel') }
    exit
}
if ($Action -eq 'Stop') {
    foreach ($name in 'tunnel','app-new','app') {
        $proc = Get-PilotProcess $name
        if ($proc) { Stop-Process -InputObject $proc }
    }
    if (Test-PilotDatabase) { & $pg -D $data -w stop -m fast; Assert-Exit 'Database stop' }
    exit
}
foreach ($hostName in @($Domain,$NewDomain)) {
    if ($hostName -notmatch '^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$') { throw 'Supply a DNS name only' }
}
if ($Domain -eq $NewDomain) { throw 'Pilot hostnames must differ' }
if (Get-PilotProcess 'tunnel') { throw 'Stop the existing pilot tunnel before restarting' }
$config = Join-Path $base 'tunnel.yml'
if ($Action -eq 'Start' -and (Test-Path -LiteralPath $config)) {
    foreach ($hostName in @($Domain,$NewDomain)) {
        $rule = '^\s*-?\s*hostname:\s*' + [regex]::Escape($hostName) + '\s*$'
        if ($hostName -eq 'pilot.invalid' -or !(Select-String -LiteralPath $config -Pattern $rule -Quiet)) { throw 'Tunnel hostname mismatch' }
    }
}
if (!(Test-Path -LiteralPath $pg)) { throw 'PostgreSQL binaries missing' }
if (!(Test-Path -LiteralPath $base)) {
    if ($Action -ne 'Prepare') { throw 'Prepare the pilot first' }
    New-Item -ItemType Directory -Path $base | Out-Null
}
$identity = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
& icacls.exe $base /inheritance:r /grant:r "*$($identity):(OI)(CI)F" | Out-Null
Assert-Exit 'Restrict pilot directory'
if (!(Test-Path -LiteralPath $keyFile)) {
    if ($Action -ne 'Prepare' -or (Test-Path -LiteralPath $data)) { throw 'Pilot secrets missing' }
    $pw = New-PilotSecret
    [IO.File]::WriteAllText($adminFile,(New-PilotSecret))
    $lines = @(
        "DATABASE_URL=postgresql://mizan:$pw@127.0.0.1:$port/mizan_pilot?connection_limit=8",
        "JWT_SECRET=$(New-PilotSecret)",
        "MFA_KEY=$((New-PilotSecret).Substring(0,64))"
    )
    Set-Content -LiteralPath $keyFile -Value $lines -Encoding Ascii
}
if (!(Test-Path -LiteralPath (Join-Path $data 'PG_VERSION'))) {
    if ($Action -ne 'Prepare') { throw 'Database missing' }
    & "$PgBin\initdb.exe" -D $data -U postgres --auth=scram-sha-256 "--pwfile=$adminFile" --encoding=UTF8 --locale=C
    Assert-Exit 'Initialize PostgreSQL'
}
if (!(Test-PilotDatabase)) {
    $starter = Start-Process -FilePath $pg -WindowStyle Hidden -PassThru -ArgumentList @('-D',"""$data""",'-l',"""$base\postgres.log""",'-o',"""-h 127.0.0.1 -p $port""",'-w','start')
    $starter.WaitForExit()
    if ($starter.ExitCode -ne 0) { throw 'Database startup failed' }
}
Set-Location -LiteralPath $backend
$env:DOTENV_CONFIG_PATH = $keyFile
foreach ($line in Get-Content -LiteralPath $keyFile) {
    $variable,$value = $line -split '=',2
    if ($variable -notin 'DATABASE_URL','JWT_SECRET','MFA_KEY') { throw 'Unexpected key' }
    [Environment]::SetEnvironmentVariable($variable, $value, 'Process')
}
if ($env:DATABASE_URL -notmatch '^postgresql://mizan:[a-f0-9]{96}@127\.0\.0\.1:55439/mizan_pilot\?connection_limit=8$') { throw 'Pilot database mismatch' }
$env:ORIGIN = 'https://' + $Domain.ToLowerInvariant()
$env:BIND = '127.0.0.1'
$env:PORT = "$apiPort"
$env:PILOT_DATA = 'fictional'
$env:MIZAN_LOCAL_ADMIN_TRIAL = $null
$env:CHROME = Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'
if ($Action -eq 'Prepare') {
    if ((Get-PilotProcess 'app') -or (Get-PilotProcess 'app-new')) { throw 'Stop the pilot before applying migrations' }
    $env:PGPASSWORD = [IO.File]::ReadAllText($adminFile)
    $params = @('-X','-w','-h','127.0.0.1','-p',"$port",'-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-At')
    $psql = Join-Path $PgBin 'psql.exe'
    $exists = & $psql @params -c "SELECT 1 FROM pg_roles WHERE rolname='mizan'"
    Assert-Exit 'Pilot database role check'
    if ($exists -ne '1') {
        $connection = [Uri]((Get-Content -LiteralPath $keyFile -First 1).Substring(13))
        $pw = $connection.UserInfo.Split(':')[1]
        if ($pw -notmatch '^[0-9a-f]{96}$') {throw 'Invalid pilot configuration'}
        "CREATE ROLE mizan LOGIN PASSWORD '$pw';" | & $psql @params
        Assert-Exit 'Pilot database role'
    }
    $exists = & $psql @params -c "SELECT 1 FROM pg_database WHERE datname='mizan_pilot'"
    Assert-Exit 'Pilot database check'
    if ($exists -ne '1') {
        & $psql @params -c 'CREATE DATABASE mizan_pilot OWNER mizan'
        Assert-Exit 'Create pilot database'
    }
    $env:PGPASSWORD = $null
    $env:NODE_ENV = 'development'
    & $node node_modules/prisma/build/index.js migrate deploy
    Assert-Exit 'Prisma migrations'
    if (!(Test-Path -LiteralPath $accountFile)) {
        $env:ACCOUNTS = $accountFile
        & $node dist/seed.js
        Assert-Exit 'Create fictional accounts'
    }
    exit
}
if ((Get-PilotProcess 'app') -or (Get-PilotProcess 'app-new')) { throw 'Pilot is already running' }
if (!(Test-Path -LiteralPath $accountFile)) { throw 'Run Prepare before Start' }
$env:NODE_ENV = 'pilot'
function Start-PilotApp([string]$Name,[string]$HostName,[int]$AppPort) {
    $env:ORIGIN = 'https://' + $HostName.ToLowerInvariant()
    $env:PORT = "$AppPort"
    $logName = if ($Name -eq 'app') { 'app' } else { 'app-new' }
    $proc = Start-Process -FilePath $node -WindowStyle Hidden -WorkingDirectory $backend -PassThru -ArgumentList 'dist/main.js' -RedirectStandardOutput "$base\$logName.log" -RedirectStandardError "$base\$logName-errors.log"
    Save-PilotProcess $proc $Name
    $ready = $false
    for ($try = 0; $try -lt 35; $try++) {
        if ($proc.HasExited) { throw "$Name exited. Check $base\$logName-errors.log" }
        try {
            $r = Invoke-RestMethod -Uri "http://127.0.0.1:$AppPort/api/v1/health" -Headers @{Host=$HostName; 'X-Forwarded-Proto'='https'} -TimeoutSec 3
            if ($r.ok) { $ready = $true; break }
        } catch { Start-Sleep -Seconds 1 }
    }
    if (!$ready) { Stop-Process -InputObject $proc; throw "$Name health check failed" }
    Write-Output "Pilot ready on 127.0.0.1:$AppPort for $HostName"
}
try {
    Start-PilotApp 'app' $Domain $apiPort
    Start-PilotApp 'app-new' $NewDomain $newApiPort
} catch {
    foreach ($name in 'app-new','app') {
        $running = Get-PilotProcess $name
        if ($running) { Stop-Process -InputObject $running }
    }
    throw
}
foreach ($variable in 'DATABASE_URL','JWT_SECRET','MFA_KEY','DOTENV_CONFIG_PATH') {
    Remove-Item -LiteralPath "Env:$variable" -ErrorAction SilentlyContinue
}
if (Test-Path -LiteralPath $config) {
    $tunnel = Start-Process -FilePath (Get-Command cloudflared.exe).Source -ArgumentList @('tunnel','--config',"""$config""",'run') -WindowStyle Hidden -PassThru -RedirectStandardOutput "$base\tunnel.log" -RedirectStandardError "$base\tunnel-errors.log"
    Save-PilotProcess $tunnel 'tunnel'
}
