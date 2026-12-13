import { lstat, readdir, rm } from "node:fs/promises";
import path from "node:path";

// 백업 폴더 이름: new Date().toISOString()의 ":"를 "-"로 바꾼 값. 예) 2026-12-13T04-00-00.123Z
const STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3}Z$/;
export const PARTIAL_PREFIX = ".partial-";
export const DAY_MS = 24 * 60 * 60 * 1000;
export const RECENT_WINDOW_MS = 30 * 60 * 1000;
export const DEFAULT_KEEP = 14;

export type BackupEntry = {
  name: string;
  path: string;
  time: Date;
  complete: boolean;
};

export function backupStamp(date: Date) {
  return date.toISOString().replaceAll(":", "-");
}

export function parseStamp(name: string): Date | null {
  if (!STAMP.test(name)) return null;
  const date = new Date(
    `${name.slice(0, 10)}T${name.slice(11, 23).replaceAll("-", ":")}Z`,
  );
  // 2026-13-45 같은 값이 다른 날짜로 넘어가지 않도록 왕복 비교한다.
  return Number.isNaN(date.getTime()) || backupStamp(date) !== name
    ? null
    : date;
}

export function parseKeep(value: string | undefined) {
  if (value === undefined || value.trim() === "") return DEFAULT_KEEP;
  if (!/^\d+$/.test(value.trim()) || Number(value) < 1)
    throw new Error("BACKUP_KEEP must be a positive integer");
  return Number(value);
}

async function isFile(file: string) {
  try {
    return (await lstat(file)).isFile();
  } catch {
    return false;
  }
}

/** 백업 이름 형식의 폴더만 돌려준다. 다른 파일·폴더·심볼릭 링크는 무시한다. */
export async function scanBackups(root: string): Promise<BackupEntry[]> {
  let names: string[];
  try {
    names = await readdir(root);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
  const entries: BackupEntry[] = [];
  for (const name of names) {
    const partial = name.startsWith(PARTIAL_PREFIX);
    const time = parseStamp(partial ? name.slice(PARTIAL_PREFIX.length) : name);
    if (!time) continue;
    const full = path.join(root, name);
    const stat = await lstat(full).catch(() => null);
    if (!stat?.isDirectory()) continue;
    const complete = !partial && (await isFile(path.join(full, "RESTORE.txt")));
    entries.push({ name, path: full, time, complete });
  }
  return entries.sort((a, b) => b.time.getTime() - a.time.getTime());
}

/** 지금 기준 window 안에 시작한 완성 백업이 있으면 돌려준다. 미래 시각 폴더는 무시한다. */
export function findRecentComplete(
  entries: BackupEntry[],
  now: Date,
  windowMs = RECENT_WINDOW_MS,
) {
  return entries.find(
    (e) =>
      e.complete &&
      now.getTime() >= e.time.getTime() &&
      now.getTime() - e.time.getTime() < windowMs,
  );
}

/**
 * 지울 백업을 고른다.
 * - 완성 백업: 최신 keep개 밖이면서 keep일보다 오래된 것만
 * - 미완성(RESTORE.txt 없음, .partial-*): 1일보다 오래된 것
 */
export function planRetention(
  entries: BackupEntry[],
  now: Date,
  keep = DEFAULT_KEEP,
) {
  const age = (e: BackupEntry) => now.getTime() - e.time.getTime();
  const complete = entries
    .filter((e) => e.complete)
    .sort((a, b) => b.time.getTime() - a.time.getTime());
  return [
    ...complete.slice(keep).filter((e) => age(e) > keep * DAY_MS),
    ...entries.filter((e) => !e.complete && age(e) > DAY_MS),
  ];
}

export async function applyRetention(
  root: string,
  options: { now: Date; keep: number; dryRun: boolean },
) {
  const doomed = planRetention(
    await scanBackups(root),
    options.now,
    options.keep,
  );
  for (const entry of doomed) {
    if (!options.dryRun) await rm(entry.path, { recursive: true, force: true });
  }
  return doomed;
}
