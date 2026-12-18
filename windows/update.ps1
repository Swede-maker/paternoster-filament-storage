# Updates PAX when the web app asks for it (Settings > Update > Update now).
# Run by the "PAX Update" scheduled task (as SYSTEM, no trigger): the app writes
# update.request into the data folder and starts the task. This runs the
# installer with the saved settings and no questions, and writes update.log and
# update.result, which the app shows while it updates. Same files and format as
# the updater on a Raspberry Pi. ASCII only (Windows PowerShell 5.1).
param(
  # Only for tests: where windows.json lives.
  [string]$Base = (Join-Path $env:ProgramData 'PAX'),
  # Only for tests: the installer to run instead of the one in the app folder.
  [string]$Installer = ''
)
$ErrorActionPreference = 'Continue'
$cfg = Get-Content (Join-Path $Base 'windows.json') -Raw | ConvertFrom-Json
$data = $cfg.dataDir
$log = Join-Path $data 'update.log'
$result = Join-Path $data 'update.result'
if (-not $Installer) { $Installer = Join-Path $cfg.appDir 'windows\install.ps1' }

function Now { (Get-Date).ToString('yyyy-MM-ddTHH:mm:sszzz') }
function Write-Line($m) { Add-Content -Path $log -Value $m -Encoding ascii }

Remove-Item (Join-Path $data 'update.request'), $result -Force -ErrorAction SilentlyContinue
Set-Content -Path $log -Value "==> Update started $(Now)" -Encoding ascii

# Tells the installer it runs from here: it then leaves this task alone instead
# of registering it again while it is running.
$env:PAX_UPDATE_RUNNING = '1'
$ps = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$code = 1
try {
  & $ps -NoProfile -ExecutionPolicy Bypass -File $Installer -Yes 2>&1 | ForEach-Object {
    # The log is shown in the app: keep the hotspot password out of it.
    Write-Line ("$_" -replace '(password:\s*)\S+', '$1(hidden)')
  }
  $code = $LASTEXITCODE
} catch {
  Write-Line "ERROR: $_"
}

if ($code -eq 0) {
  Write-Line "==> Update finished $(Now)"
  Set-Content -Path $result -Value "ok $(Now)" -Encoding ascii
} else {
  Write-Line "==> Update FAILED (exit $code) $(Now)"
  Set-Content -Path $result -Value "failed $code $(Now)" -Encoding ascii
}

# The installer stops the app while it builds: make sure it is back either way.
# (Not in a test run with its own installer: that must not touch a real PAX.)
if ($PSBoundParameters.ContainsKey('Installer')) { exit 0 }
foreach ($t in 'PAX App', 'PAX Agent') {
  $task = Get-ScheduledTask -TaskName $t -ErrorAction SilentlyContinue
  if ($task -and $task.State -ne 'Running') { Start-ScheduledTask -TaskName $t -ErrorAction SilentlyContinue }
}
exit 0
