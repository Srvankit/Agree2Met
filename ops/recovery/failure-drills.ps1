param(
  [string]$DatabaseUrl = "postgresql://agree2met:agree2met_dev_pass@localhost:5433/agree2met_test?schema=public",
  [string]$RedisUrl = "redis://localhost:6379/1",
  [string]$StorageBucket = "agree2met-test",
  [switch]$AllowNonTest
)

$ErrorActionPreference = "Stop"

# Strict fail-closed safety guard against targeting non-test infrastructure
if (-not $AllowNonTest) {
  if ($DatabaseUrl -notmatch "/[^/]*_test(\?|$)") {
    Write-Error "[RECOVERY-GUARD] Refusing non-test DatabaseUrl '$DatabaseUrl'. Target DB name must end with '_test' or pass -AllowNonTest."
    exit 1
  }
  if ($StorageBucket -notmatch "-test($|-)") {
    Write-Error "[RECOVERY-GUARD] Refusing non-test StorageBucket '$StorageBucket'. Target bucket must end with '-test' or pass -AllowNonTest."
    exit 1
  }
  if ($RedisUrl -match "/0($|\?)") {
    Write-Error "[RECOVERY-GUARD] Refusing Redis DB index /0 '$RedisUrl'. Use isolated index /1+ or pass -AllowNonTest."
    exit 1
  }
}

$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$serverDir = Join-Path $repoRoot "server"

Push-Location $serverDir
try {
  $env:NODE_ENV = "test"
  $env:DATABASE_URL = $DatabaseUrl
  $env:REDIS_URL = $RedisUrl
  $env:STORAGE_BUCKET = $StorageBucket
  if ($AllowNonTest) {
    & node node_modules/tsx/dist/cli.mjs scripts/recovery/failure-drills.ts --allow-non-test
  } else {
    & node node_modules/tsx/dist/cli.mjs scripts/recovery/failure-drills.ts
  }
  if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
  }
} finally {
  Pop-Location
}
