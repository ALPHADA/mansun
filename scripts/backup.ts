import "dotenv/config";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import {
  PARTIAL_PREFIX,
  applyRetention,
  backupStamp,
  findRecentComplete,
  parseKeep,
  scanBackups,
} from "./backup-retention";
const url = new URL(process.env.MANSUN_DATABASE_URL!);
if (!url.pathname.startsWith("/mansun_market"))
  throw new Error("Only marketplace databases may be backed up");
const args = new Set(process.argv.slice(2));
for (const arg of args)
  if (arg !== "--dry-run" && arg !== "--force")
    throw new Error(`Unknown argument: ${arg} (use --dry-run or --force)`);
const dryRun = args.has("--dry-run");
const force = args.has("--force");
// BACKUP_KEEP 오타로 백업 자체가 멈추지 않도록, 잘못된 값이면 정리만 건너뛴다.
let keep: number | undefined;
try {
  keep = parseKeep(process.env.BACKUP_KEEP);
} catch (e) {
  console.error(
    "Skipping cleanup:",
    e instanceof Error ? e.message : "invalid BACKUP_KEEP",
  );
}
const root = path.resolve(process.env.BACKUP_DIR || "data/backups");
const now = new Date();
const stamp = backupStamp(now);

async function createBackup() {
  // 검증을 마칠 때까지 .partial-<stamp>에 만들고, 끝나면 <stamp>로 이름을 바꾼다.
  const destination = path.join(root, PARTIAL_PREFIX + stamp);
  await mkdir(destination, { recursive: true, mode: 0o700 });
  const env = { ...process.env, PGPASSWORD: decodeURIComponent(url.password) };
  const dump = spawnSync(
    "pg_dump",
    [
      "-Fc",
      "-h",
      url.hostname,
      "-p",
      url.port || "5432",
      "-U",
      decodeURIComponent(url.username) || process.env.USER || "",
      "-d",
      url.pathname.slice(1),
      "-f",
      path.join(destination, "database.dump"),
    ],
    { env, encoding: "utf8" },
  );
  if (dump.status !== 0) throw new Error("Database backup failed");
  const uploads = path.resolve(process.env.UPLOAD_DIR || "data/uploads");
  await mkdir(uploads, { recursive: true, mode: 0o700 });
  const archive = spawnSync("tar", [
    "-czf",
    path.join(destination, "uploads.tar.gz"),
    "-C",
    uploads,
    ".",
  ]);
  if (archive.status !== 0) throw new Error("Upload backup failed");
  const verify = spawnSync(
    "pg_restore",
    ["--list", path.join(destination, "database.dump")],
    { encoding: "utf8" },
  );
  if (verify.status !== 0) throw new Error("Backup verification failed");
  await writeFile(
    path.join(destination, "RESTORE.txt"),
    "Restore database.dump into a separate mansun_market_restore database, then extract uploads.tar.gz into its private UPLOAD_DIR. Never restore over the legacy mansun database.\n",
  );
  const final = path.join(root, stamp);
  await rename(destination, final);
  console.log("Verified backup:", final);
}

const recent = force
  ? undefined
  : findRecentComplete(await scanBackups(root), now);
let failure: unknown;
if (recent) {
  console.log(
    `Skipping backup: ${recent.name} was completed less than 30 minutes ago (use --force to override)`,
  );
} else if (dryRun) {
  console.log("Dry run: would create backup", path.join(root, stamp));
} else {
  try {
    await createBackup();
  } catch (e) {
    failure = e;
  }
}
// 백업이 실패해도 정리는 한다. 최신 완성본 keep개는 항상 남으므로 안전하다.
let removed: Awaited<ReturnType<typeof applyRetention>> = [];
try {
  if (keep !== undefined)
    removed = await applyRetention(root, { now: new Date(), keep, dryRun });
} catch (e) {
  if (!failure) throw e;
  console.error(
    "Backup cleanup failed:",
    e instanceof Error ? e.message : "unknown",
  );
}
for (const entry of removed)
  console.log(
    `${dryRun ? "Would delete" : "Deleted"} ${entry.complete ? "old" : "incomplete"} backup:`,
    entry.name,
  );
if (dryRun && keep !== undefined && removed.length === 0)
  console.log("Dry run: nothing to delete");
if (failure) throw failure;
if (keep === undefined) process.exitCode = 1;
