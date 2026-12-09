param(
  [string]$TargetDb = "agree2met_mig_test",
  [string]$PostgresContainer = "agree2met-postgres",
  [string]$PostgresUser = "agree2met",
  [string]$PostgresPass = "agree2met_dev_pass",
  [int]$PostgresPort = 5433,
  [string]$RedisUrl = "redis://localhost:6379/2",
  [string]$StorageBucket = "agree2met-test",
  [switch]$KeepDb,
  [switch]$AllowNonTest
)

$ErrorActionPreference = "Stop"

# Strict non-test guard
if (-not $AllowNonTest) {
  if ($TargetDb -notmatch "_test$") {
    Write-Error "[RECOVERY-GUARD] TargetDb '$TargetDb' must end with '_test'; refusing to touch non-test database without -AllowNonTest."
    exit 1
  }
  if ($StorageBucket -notmatch "-test($|-)") {
    Write-Error "[RECOVERY-GUARD] StorageBucket '$StorageBucket' must end with '-test'; refusing non-test bucket without -AllowNonTest."
    exit 1
  }
  if ($RedisUrl -match "/0($|\?)") {
    Write-Error "[RECOVERY-GUARD] RedisUrl '$RedisUrl' cannot use DB /0 without -AllowNonTest."
    exit 1
  }
}

$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$serverDir = Join-Path $repoRoot "server"
$wtPath = Join-Path $env:TEMP ("agree2met-wt-p09-" + [DateTimeOffset]::UtcNow.ToUnixTimeSeconds())
$migDbUrl = "postgresql://${PostgresUser}:${PostgresPass}@localhost:${PostgresPort}/${TargetDb}?schema=public"

$swTotal = [System.Diagnostics.Stopwatch]::StartNew()

try {
  Write-Host "[B4] Creating scratch database '$TargetDb' on '$PostgresContainer'..."
  docker exec $PostgresContainer psql -U $PostgresUser -d postgres -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$TargetDb' AND pid <> pg_backend_pid();" | Out-Null
  docker exec $PostgresContainer psql -U $PostgresUser -d postgres -c "DROP DATABASE IF EXISTS `"$TargetDb`";" | Out-Null
  docker exec $PostgresContainer psql -U $PostgresUser -d postgres -c "CREATE DATABASE `"$TargetDb`" OWNER `"$PostgresUser`";" | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Failed creating scratch DB $TargetDb" }

  Write-Host "[B4] Adding git worktree at tag 'phase-09-complete' -> $wtPath..."
  Push-Location $repoRoot
  try {
    git worktree add --detach $wtPath phase-09-complete
    if ($LASTEXITCODE -ne 0) { throw "git worktree add failed for phase-09-complete" }
  } finally {
    Pop-Location
  }

  $wtServer = Join-Path $wtPath "server"
  Push-Location $wtServer
  try {
    $env:PUPPETEER_SKIP_DOWNLOAD = "true"
    $env:DATABASE_URL = $migDbUrl
    $env:REDIS_URL = $RedisUrl
    $env:STORAGE_BUCKET = $StorageBucket
    $env:JWT_ACCESS_SECRET = "agree2met_mig_test_jwt_access_secret_minimum_32_chars"
    $env:JWT_REFRESH_SECRET = "agree2met_mig_test_jwt_refresh_secret_minimum_32_chars"
    $env:NODE_ENV = "test"

    Write-Host "[B4] Installing dependencies & generating Phase 9 Prisma client in worktree..."
    cmd /c "npm ci --silent"
    if ($LASTEXITCODE -ne 0) { throw "npm ci failed in phase-09-complete worktree" }

    cmd /c "npx prisma generate"
    if ($LASTEXITCODE -ne 0) { throw "prisma generate failed in phase-09-complete worktree" }

    Write-Host "[B4] Deploying Phase 9 migrations to '$TargetDb'..."
    cmd /c "npx prisma migrate deploy"
    if ($LASTEXITCODE -ne 0) { throw "Phase 9 prisma migrate deploy failed" }

    Write-Host "[B4] Seeding Phase 9 database '$TargetDb'..."
    cmd /c "npx tsx prisma/seed.ts"
    if ($LASTEXITCODE -ne 0) { throw "Phase 9 seed failed" }
  } finally {
    Pop-Location
  }

  Write-Host "[B4] Applying HEAD migrations (Phases 10-11) onto seeded Phase 9 database '$TargetDb'..."
  Push-Location $serverDir
  try {
    $env:DATABASE_URL = $migDbUrl
    $env:REDIS_URL = $RedisUrl
    $env:STORAGE_BUCKET = $StorageBucket
    $env:NODE_ENV = "test"

    cmd /c "npx prisma migrate deploy"
    if ($LASTEXITCODE -ne 0) { throw "HEAD prisma migrate deploy failed on Phase 9 DB" }

    Write-Host "[B4] Verifying migrated schema, row counts, audit chains, and live HEAD app boot..."
    if ($AllowNonTest) {
      & node node_modules/tsx/dist/cli.mjs scripts/recovery/migration-upgrade-verify.ts --allow-non-test
    } else {
      & node node_modules/tsx/dist/cli.mjs scripts/recovery/migration-upgrade-verify.ts
    }
    if ($LASTEXITCODE -ne 0) { throw "Migration verification failed with exit $LASTEXITCODE" }
  } finally {
    Pop-Location
  }

  $swTotal.Stop()
  Write-Host "[B4] MIGRATION_UPGRADE_DRILL_MS=$($swTotal.ElapsedMilliseconds)"
} finally {
  if (Test-Path $wtPath) {
    Push-Location $repoRoot
    try {
      git worktree remove --force $wtPath 2>&1 | Out-Null
    } finally {
      Pop-Location
    }
  }
  if (-not $KeepDb) {
    docker exec $PostgresContainer psql -U $PostgresUser -d postgres -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$TargetDb' AND pid <> pg_backend_pid();" 2>$null | Out-Null
    docker exec $PostgresContainer psql -U $PostgresUser -d postgres -c "DROP DATABASE IF EXISTS `"$TargetDb`";" 2>$null | Out-Null
  }
}
