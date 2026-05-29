# DFX Syndicate Watchdog - Health Monitor
# Purpose: Poll /api/health endpoint and log status
# Note: This watchdog ONLY logs health status. It does NOT auto-restart the backend.
# It does NOT kill Python, MT5, or any processes.

param(
    [string]$HealthUrl = "http://127.0.0.1:8000/api/health",
    [int]$IntervalSeconds = 30,
    [string]$LogFile = "C:\Logs\dfx-watchdog.log"
)

# Ensure log directory exists
$LogDir = Split-Path $LogFile
if (-not (Test-Path $LogDir)) {
    New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
}

function Write-Log {
    param([string]$Message)
    $Timestamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    $LogEntry = "[$Timestamp] $Message"
    Write-Host $LogEntry
    Add-Content -Path $LogFile -Value $LogEntry -ErrorAction SilentlyContinue
}

Write-Log "DFX Watchdog started. Health URL: $HealthUrl. Poll interval: $IntervalSeconds seconds."
Write-Log "WARNING: This watchdog does NOT auto-restart. It only monitors and logs."

while ($true) {
    try {
        $Response = Invoke-WebRequest -Uri $HealthUrl -TimeoutSec 5 -UseBasicParsing -ErrorAction Stop
        $StatusCode = $Response.StatusCode
        
        if ($StatusCode -eq 200) {
            try {
                $Body = $Response.Content | ConvertFrom-Json
                $Status = $Body.status
                $Timestamp = $Body.timestamp
                Write-Log "Health check OK | Status: $Status | Timestamp: $Timestamp"
            }
            catch {
                Write-Log "Health check OK (HTTP 200) but response JSON parse failed: $_"
            }
        }
        else {
            Write-Log "Health check returned HTTP $StatusCode"
        }
    }
    catch [System.Net.WebException] {
        Write-Log "Health check failed: Connection error - $($_.Exception.Message)"
    }
    catch {
        Write-Log "Health check failed: $($_.Exception.Message)"
    }
    
    Start-Sleep -Seconds $IntervalSeconds
}
