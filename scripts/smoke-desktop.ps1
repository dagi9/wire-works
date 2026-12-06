param()

$exe = Join-Path $PSScriptRoot '..\release\win-unpacked\koko wire works.exe'
if (-not (Test-Path $exe)) { throw "Packaged executable not found: $exe" }
$log = Join-Path $env:TEMP 'wire-works-desktop-smoke.log'
$errorLog = Join-Path $env:TEMP 'wire-works-desktop-smoke.err'
Remove-Item $log, $errorLog -Force -ErrorAction SilentlyContinue
$process = Start-Process -FilePath $exe -PassThru -WindowStyle Hidden -RedirectStandardOutput $log -RedirectStandardError $errorLog
Start-Sleep -Seconds 12
try {
  $alive = Get-Process -Id $process.Id -ErrorAction Stop
  [pscustomobject]@{
    pid = $alive.Id
    processName = $alive.ProcessName
    mainWindowTitle = $alive.MainWindowTitle
  } | ConvertTo-Json -Compress
} finally {
  if (-not $process.HasExited) { Stop-Process -Id $process.Id -Force }
  Start-Sleep -Milliseconds 250
  Write-Output 'stdout:'
  if (Test-Path $log) { Get-Content $log -Raw }
  Write-Output 'stderr:'
  if (Test-Path $errorLog) { Get-Content $errorLog -Raw }
}
