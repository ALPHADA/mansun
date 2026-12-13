import { afterEach, beforeEach, expect, it } from "vitest";
import {
  mkdir,
  mkdtemp,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  DAY_MS,
  applyRetention,
  backupStamp,
  findRecentComplete,
  parseKeep,
  parseStamp,
  planRetention,
  scanBackups,
} from "../scripts/backup-retention";

const NOW = new Date("2026-12-13T07:00:00.000Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);
let root: string;

async function backup(name: string, complete = true) {
  const dir = path.join(root, name);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "database.dump"), "dump");
  if (complete) await writeFile(path.join(dir, "RESTORE.txt"), "restore");
  return name;
}
const daily = (days: number) => backupStamp(ago(days * DAY_MS));
const remaining = async () => (await readdir(root)).sort();

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "mansun-backup-"));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

it("parses only real backup stamps", () => {
  expect(parseStamp("2026-12-03T18-59-54.751Z")?.toISOString()).toBe(
    "2026-12-03T18:59:54.751Z",
  );
  expect(parseStamp("pre-deploy-202610041710.dump")).toBeNull();
  expect(parseStamp("2026-13-45T19-00-00.000Z")).toBeNull();
  expect(parseStamp("2026-12-03T18:59:54.751Z")).toBeNull();
  expect(backupStamp(NOW)).toBe("2026-12-13T07-00-00.000Z");
});

it("validates BACKUP_KEEP", () => {
  expect(parseKeep(undefined)).toBe(14);
  expect(parseKeep("")).toBe(14);
  expect(parseKeep("30")).toBe(30);
  for (const bad of ["0", "-1", "abc", "1.5", "1e3"])
    expect(() => parseKeep(bad)).toThrow();
});

it("keeps 14 daily backups and removes only older ones beyond them", async () => {
  const names = [];
  for (let day = 0; day < 20; day++) names.push(await backup(daily(day)));
  const removed = await applyRetention(root, {
    now: NOW,
    keep: 14,
    dryRun: false,
  });
  // 15~19일 전 백업만 삭제 (14일 전 백업은 15번째지만 14일을 넘지 않아 남는다)
  expect(removed.map((e) => e.name).sort()).toEqual(names.slice(15).sort());
  expect(await remaining()).toEqual(names.slice(0, 15).sort());
});

it("never removes the newest complete backups even when they are old", async () => {
  const names = [];
  for (let i = 0; i < 16; i++) names.push(await backup(daily(100 + i)));
  await applyRetention(root, { now: NOW, keep: 14, dryRun: false });
  expect(await remaining()).toEqual(names.slice(0, 14).sort());
});

it("does not count incomplete backups toward the newest kept", async () => {
  const complete = [];
  for (let i = 0; i < 14; i++) complete.push(await backup(daily(30 + i)));
  // 더 최근이지만 미완성인 폴더가 최신 14개 자리를 차지하면 안 된다.
  for (let i = 0; i < 5; i++) await backup(daily(2 + i), false);
  await applyRetention(root, { now: NOW, keep: 14, dryRun: false });
  expect(await remaining()).toEqual(complete.sort());
});

it("keeps recent incomplete folders and removes old ones", async () => {
  const keepMe = await backup(backupStamp(ago(DAY_MS - 60_000)), false);
  const old = await backup(backupStamp(ago(DAY_MS + 60_000)), false);
  const removed = await applyRetention(root, {
    now: NOW,
    keep: 14,
    dryRun: false,
  });
  expect(removed.map((e) => e.name)).toEqual([old]);
  expect(await remaining()).toEqual([keepMe]);
});

it("treats .partial- folders as incomplete even with RESTORE.txt", async () => {
  const recent = await backup(`.partial-${backupStamp(ago(60_000))}`, true);
  const old = await backup(`.partial-${daily(2)}`, true);
  const entries = await scanBackups(root);
  expect(entries.every((e) => !e.complete)).toBe(true);
  expect(findRecentComplete(entries, NOW)).toBeUndefined();
  await applyRetention(root, { now: NOW, keep: 14, dryRun: false });
  expect(await remaining()).toEqual([recent]);
  expect(await remaining()).not.toContain(old);
});

it("leaves names that are not backup stamps untouched", async () => {
  await writeFile(path.join(root, "pre-deploy-202610041710.dump"), "dump");
  await backup("manual-copy", false);
  await backup(".partial-garbage", false);
  await writeFile(path.join(root, daily(40)), "a file, not a folder");
  const removed = await applyRetention(root, {
    now: NOW,
    keep: 1,
    dryRun: false,
  });
  expect(removed).toEqual([]);
  expect(await remaining()).toHaveLength(4);
});

it("dry run lists deletions without removing anything", async () => {
  for (let day = 0; day < 20; day++) await backup(daily(day));
  await backup(daily(3), false);
  const before = await remaining();
  const removed = await applyRetention(root, {
    now: NOW,
    keep: 14,
    dryRun: true,
  });
  expect(removed).toHaveLength(5);
  expect(await remaining()).toEqual(before);
});

it("returns nothing when the backup folder does not exist", async () => {
  const missing = path.join(root, "missing");
  expect(
    await applyRetention(missing, { now: NOW, keep: 14, dryRun: true }),
  ).toEqual([]);
  await expect(readdir(missing)).rejects.toThrow();
});

it("detects a complete backup made within the last 30 minutes", async () => {
  await backup(backupStamp(ago(31 * 60_000)));
  expect(findRecentComplete(await scanBackups(root), NOW)).toBeUndefined();
  await backup(backupStamp(ago(29 * 60_000)), false);
  expect(findRecentComplete(await scanBackups(root), NOW)).toBeUndefined();
  const recent = await backup(backupStamp(ago(29 * 60_000 + 1)));
  expect(findRecentComplete(await scanBackups(root), NOW)?.name).toBe(recent);
});

it("plans retention purely from entries", () => {
  const entry = (days: number, complete: boolean) => ({
    name: daily(days),
    path: "",
    time: ago(days * DAY_MS),
    complete,
  });
  expect(planRetention([entry(20, true)], NOW, 14)).toEqual([]);
  expect(planRetention([entry(0, true), entry(20, true)], NOW, 1)).toEqual([
    entry(20, true),
  ]);
});

it("ignores stamp-named symlinks, even to old backups", async () => {
  const outside = await mkdtemp(path.join(tmpdir(), "mansun-target-"));
  try {
    await writeFile(path.join(outside, "keep.txt"), "x");
    await symlink(outside, path.join(root, daily(40)));
    expect(await scanBackups(root)).toEqual([]);
    await applyRetention(root, { now: NOW, keep: 1, dryRun: false });
    expect(await readdir(outside)).toEqual(["keep.txt"]);
    expect(await remaining()).toHaveLength(1);
  } finally {
    await rm(outside, { recursive: true, force: true });
  }
});

it("does not skip because of a future-stamped backup", async () => {
  await backup(backupStamp(new Date(NOW.getTime() + 60_000)));
  expect(findRecentComplete(await scanBackups(root), NOW)).toBeUndefined();
});
