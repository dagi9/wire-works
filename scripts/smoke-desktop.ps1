param()

$exe = Join-Path $PSScriptRoot '..\release\win-unpacked\Wire Works CAD.exe'
if (-not (Test-Path $exe)) { throw "Packaged executable not found: $exe" }
$log = Join-Path $env:TEMP 'wire-works-desktop-smoke.log'
$errorLog = Join-Path $env:TEMP 'wire-works-desktop-smoke.err'
$process = Start-Process -FilePath $exe -PassThru -WindowStyle Hidden -RedirectStandardOutput $log -RedirectStandardError $errorLog
Start-Sleep -Seconds 12
try {
  $alive = Get-Process -Id $process.Id -ErrorAction Stop
  [pscustomobject]@{
    pid = $alive.Id
    processName = $alive.ProcessName
    mainWindowTitle = $alive.MainWindowTitle
    stdout = $null
    stderr = $null
  } | ConvertTo-Json -Depth 4
} finally {
  if (-not $process.HasExited) { Stop-Process -Id $process.Id -Force }
  if (Test-Path $log) { Write-Output ("stdout:`n{0}" -f [IO.File]::ReadAllText($log)) }
  if (Test-Path $errorLog) { Write-Output ("stderr:`n{0}" -f [IO.File]::ReadAllText($errorLog)) }
}
