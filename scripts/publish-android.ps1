param(
    [Parameter(Mandatory=$true)][string]$ApkPath,
    [string]$NotesAr = '',
    [string]$NotesFr = ''
)
$ErrorActionPreference = 'Stop'
$base = Join-Path $env:LOCALAPPDATA 'MizanPilot'
$root = Split-Path -Parent $PSScriptRoot
$apk = (Resolve-Path -LiteralPath $ApkPath).Path
$destination = Join-Path $base 'Mizan-Pilot.apk'
$sdk = Join-Path $env:LOCALAPPDATA 'Android/sdk/build-tools'
$buildTools = Get-ChildItem -LiteralPath $sdk -Directory | Sort-Object Name -Descending | Select-Object -First 1
$env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr'
$signer = Join-Path $buildTools.FullName 'apksigner.bat'
$aapt = Join-Path $buildTools.FullName 'aapt.exe'
function Read-Package([string]$Path) {
    $badging = & $aapt dump badging $Path
    if ($LASTEXITCODE -ne 0) { throw 'Could not inspect APK' }
    $line = $badging | Where-Object { $_ -match "^package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'" } | Select-Object -First 1
    if (!$line -or $line -notmatch "^package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'" ) { throw 'Invalid APK version' }
    return @{ Package=$Matches[1]; Build=[long]$Matches[2]; Version=$Matches[3] }
}
function Read-Signer([string]$Path) {
    $cert = & $signer verify --print-certs $Path | Select-String '^Signer #1 certificate SHA-256 digest:'
    if ($LASTEXITCODE -ne 0 -or !$cert) { throw 'APK signature verification failed' }
    return $cert.Line
}
$lock = [IO.File]::Open((Join-Path $base 'publish-android.lock'), 'OpenOrCreate', 'ReadWrite', 'None')
try {
    $previous = Read-Package $destination
    $next = Read-Package $apk
    if ($next.Package -ne $previous.Package -or $next.Build -le $previous.Build) { throw 'Use the same application ID and a higher build number' }
    if ($next.Version -notmatch '^\d+\.\d+\.\d+$') { throw 'Use a version such as 1.2.1' }
    if ((Read-Signer $apk) -ne (Read-Signer $destination)) { throw 'The update must use the same signing key as the installed application' }
    if ($NotesAr.Length -gt 1500 -or $NotesFr.Length -gt 1500) { throw 'Release notes must be 1500 characters or fewer' }
    $env:DOTENV_CONFIG_PATH = Join-Path $base 'keys.local'
    $env:MIZAN_RELEASE = @{enabled=$true;build=$next.Build;version=$next.Version;notesAr=$NotesAr;notesFr=$NotesFr;url='https://mizan.auresnix.com/downloads/Mizan-Pilot.apk'} | ConvertTo-Json -Compress
    $env:MIZAN_SOURCE_APK = $apk
    $env:MIZAN_DEST_APK = $destination
    Push-Location (Join-Path $root 'backend')
    try {
@'
const {db,clean}=require('./dist/core');
const fs=require('node:fs');
(async()=>{
  if(new URL(process.env.DATABASE_URL).pathname !== '/mizan_pilot') throw Error('Pilot database required');
  const value=JSON.parse(process.env.MIZAN_RELEASE);
  const old=await db.systemSetting.findUnique({where:{key:'androidRelease'}});
  if(old?.value?.build >= value.build) throw Error('Release build must increase');
  const dest=process.env.MIZAN_DEST_APK, stage=dest+'.new';
  fs.copyFileSync(process.env.MIZAN_SOURCE_APK,stage);
  const previous=dest+'.previous';
  fs.copyFileSync(dest,previous);
  fs.renameSync(stage,dest);
  try { await db.$transaction(async tx=>{
    await tx.systemSetting.upsert({where:{key:'androidRelease'},create:{key:'androidRelease',value:clean(value)},update:{value:clean(value)}});
    await tx.auditLog.create({data:{action:'ANDROID_RELEASE',entityType:'SystemSetting',entityId:'androidRelease',requestCorrelationId:require('node:crypto').randomUUID(),metadata:{build:value.build,source:'server-publish'}}});
  });
  } catch(error) {fs.renameSync(previous,dest);throw error;}
  fs.unlinkSync(previous);
  console.log('Published Android '+value.version+' build '+value.build);
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>db.$disconnect());
'@ | node
        if ($LASTEXITCODE -ne 0) { throw 'Publication incomplete. The APK may already be available. Check the release in administrator Settings before retrying.' }
    } finally { Pop-Location }
} finally {
    $lock.Dispose()
    foreach ($variable in 'DOTENV_CONFIG_PATH','MIZAN_RELEASE','MIZAN_SOURCE_APK','MIZAN_DEST_APK') { Remove-Item -LiteralPath "Env:$variable" -ErrorAction SilentlyContinue }
}
