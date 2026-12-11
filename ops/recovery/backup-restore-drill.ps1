param(
  [string]$SourceDb = "agree2met_test",
  [string]$RestoreDb = "agree2met_test_restore",
  [string]$SourceBucket = "agree2met-test",
  [string]$RestoreBucket = "agree2met-test-restore",
  [string]$PostgresContainer = "agree2met-postgres",
  [string]$PostgresUser = "agree2met",
  [string]$DatabaseHost = "localhost",
  [int]$DatabasePort = 5433,
  [string]$DatabasePass = "agree2met_dev_pass",
  [switch]$AllowNonTest,
  [switch]$KeepRestored
)

$ErrorActionPreference = "Stop"

# Strict safety check refusing non-test targets unless -AllowNonTest is explicitly supplied
if (-not $AllowNonTest) {
  $bad = @()
  if (-not ($SourceDb -match "_test$")) { $bad += "SourceDb '$SourceDb' must end with '_test'" }
  if (-not ($RestoreDb -match "_test(_restore)?$")) { $bad += "RestoreDb '$RestoreDb' must be an isolated *_test* database" }
  if (-not ($SourceBucket -match "-test$")) { $bad += "SourceBucket '$SourceBucket' must end with '-test'" }
  if (-not ($RestoreBucket -match "-test(-restore)?$")) { $bad += "RestoreBucket '$RestoreBucket' must be an isolated *-test* bucket" }
  if ($SourceDb -eq "agree2met_db" -or $RestoreDb -eq "agree2met_db" -or $SourceBucket -eq "agree2met-dev" -or $RestoreBucket -eq "agree2met-dev") {
    $bad += "Refusing to target development DB or bucket"
  }
  if ($bad.Count -gt 0) {
    Write-Error ("[RECOVERY-GUARD] " + ($bad -join "; ") + ". Pass -AllowNonTest only for intentional non-test use.")
    exit 1
  }
}

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$ServerDir = Join-Path $RepoRoot "server"
$ScratchDir = Join-Path $env:TEMP ("agree2met-recovery-" + (Get-Date -Format "yyyyMMdd-HHmmss"))
$DumpFile = Join-Path $ScratchDir "$SourceDb.dump"
$BucketMirrorDir = Join-Path $ScratchDir "bucket-mirror"
$ExtraFlag = if ($AllowNonTest) { @("--allow-non-test") } else { @() }

$SourceDbUrl = "postgresql://${PostgresUser}:${DatabasePass}@${DatabaseHost}:${DatabasePort}/${SourceDb}?schema=public"
$RestoreDbUrl = "postgresql://${PostgresUser}:${DatabasePass}@${DatabaseHost}:${DatabasePort}/${RestoreDb}?schema=public"

New-Item -ItemType Directory -Path $ScratchDir -Force | Out-Null
Write-Host "=== Agree2Met Backup & Restore Drill ==="
Write-Host "Source DB: $SourceDb | Restore DB: $RestoreDb"
Write-Host "Source Bucket: $SourceBucket | Restore Bucket: $RestoreBucket"

$swTotal = [System.Diagnostics.Stopwatch]::StartNew()

# 0. Ensure sample document & attachment artifacts exist in source test environment
Push-Location $ServerDir
try {
  npx tsx scripts/recovery/recovery-lib.ts seed-sample-artifacts @ExtraFlag
  if ($LASTEXITCODE -ne 0) { throw "seed-sample-artifacts failed" }

  # 1. pg_dump custom format
  $swDump = [System.Diagnostics.Stopwatch]::StartNew()
  docker exec $PostgresContainer pg_dump -U $PostgresUser -Fc -d $SourceDb -f "/tmp/$SourceDb.dump"
  if ($LASTEXITCODE -ne 0) { throw "pg_dump failed" }
  docker cp "${PostgresContainer}:/tmp/$SourceDb.dump" $DumpFile
  if ($LASTEXITCODE -ne 0) { throw "docker cp dump failed" }
  docker exec $PostgresContainer rm -f "/tmp/$SourceDb.dump" | Out-Null
  $swDump.Stop()
  $dumpBytes = (Get-Item $DumpFile).Length
  Write-Host ("DB_DUMP_MS={0} DUMP_BYTES={1}" -f $swDump.ElapsedMilliseconds, $dumpBytes)

  # 2. Mirror S3 source bucket to local staging directory
  $swMirror = [System.Diagnostics.Stopwatch]::StartNew()
  npx tsx scripts/recovery/recovery-lib.ts mirror-bucket $SourceBucket $BucketMirrorDir @ExtraFlag
  if ($LASTEXITCODE -ne 0) { throw "mirror-bucket failed" }
  $swMirror.Stop()
  Write-Host ("S3_BACKUP_MS={0}" -f $swMirror.ElapsedMilliseconds)

if ($SourceDb -notmatch '^[a-zA-Z0-9_]+$' -or $RestoreDb -notmatch '^[a-zA-Z0-9_]+$') {
  Write-Error "[RECOVERY-GUARD] Invalid database identifier characters."
  exit 1
}

  # 3. Create fresh restore database and pg_restore custom dump
  $swDbRestore = [System.Diagnostics.Stopwatch]::StartNew()
  docker exec $PostgresContainer psql -U $PostgresUser -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS $RestoreDb WITH (FORCE);" | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "DROP DATABASE failed" }
  docker exec $PostgresContainer psql -U $PostgresUser -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE $RestoreDb;" | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "CREATE DATABASE failed" }
  docker cp $DumpFile "${PostgresContainer}:/tmp/$RestoreDb.dump"
  if ($LASTEXITCODE -ne 0) { throw "docker cp dump into container failed" }
  docker exec $PostgresContainer pg_restore -U $PostgresUser -d $RestoreDb --no-owner --no-privileges "/tmp/$RestoreDb.dump"
  if ($LASTEXITCODE -ne 0) { throw "pg_restore failed" }
  docker exec $PostgresContainer rm -f "/tmp/$RestoreDb.dump" | Out-Null
  $swDbRestore.Stop()
  Write-Host ("DB_RESTORE_MS={0}" -f $swDbRestore.ElapsedMilliseconds)

  # 4. Restore S3 objects into fresh bucket
  $swS3Restore = [System.Diagnostics.Stopwatch]::StartNew()
  npx tsx scripts/recovery/recovery-lib.ts restore-bucket $BucketMirrorDir $RestoreBucket @ExtraFlag
  if ($LASTEXITCODE -ne 0) { throw "restore-bucket failed" }
  $swS3Restore.Stop()
  Write-Host ("S3_RESTORE_MS={0}" -f $swS3Restore.ElapsedMilliseconds)

  # 5. Verify row counts, verifyChain on every agreement, and verify S3 document & attachment hashes
  $swVerify = [System.Diagnostics.Stopwatch]::StartNew()
  npx tsx scripts/recovery/recovery-lib.ts verify-restored $SourceDbUrl $RestoreDbUrl $RestoreBucket @ExtraFlag
  if ($LASTEXITCODE -ne 0) { throw "verify-restored failed" }
  $swVerify.Stop()
  Write-Host ("VERIFY_RESTORED_MS={0}" -f $swVerify.ElapsedMilliseconds)

  # 6. Start the live API server against restored DB & bucket, login, and open an agreement
  $swApp = [System.Diagnostics.Stopwatch]::StartNew()
  npx tsx scripts/recovery/recovery-lib.ts smoke-restored-app $RestoreDbUrl $RestoreBucket 5055 @ExtraFlag
  if ($LASTEXITCODE -ne 0) { throw "smoke-restored-app failed" }
  $swApp.Stop()
  Write-Host ("APP_SMOKE_MS={0}" -f $swApp.ElapsedMilliseconds)
}
finally {
  $ErrorActionPreference = "Continue"
  if (-not $KeepRestored) {
    docker exec $PostgresContainer psql -U $PostgresUser -d postgres -c "DROP DATABASE IF EXISTS `"$RestoreDb`" WITH (FORCE);" 2>$null | Out-Null
    npx tsx scripts/recovery/recovery-lib.ts purge-bucket $RestoreBucket @ExtraFlag 2>$null | Out-Null
  }
  Pop-Location
  Remove-Item -Path $ScratchDir -Recurse -Force -ErrorAction SilentlyContinue
  $swTotal.Stop()
  Write-Host ("TOTAL_DRILL_MS={0}" -f $swTotal.ElapsedMilliseconds)
}
