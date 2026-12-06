import { validBizNo } from "../lib/model";
// 국세청 사업자등록 상태 조회(공공데이터포털 15081808). 조회 화면의 참고 정보라
// 인증키가 없거나 응답이 늦거나 틀리면 null을 돌려 화면에서 조용히 뺀다.
export const ntsSource = {
  name: "국세청 사업자등록 상태 조회",
  url: "https://www.data.go.kr/data/15081808/openapi.do",
};
export type BizStatus = {
  state: "active" | "suspended" | "closed" | "unregistered";
  taxType: string;
  // 폐업일(YYYY-MM-DD). 폐업자가 아니거나 값이 없으면 빈 문자열.
  closedOn: string;
};
type Fetcher = (url: URL, init: RequestInit) => Promise<Response>;
const states = { "01": "active", "02": "suspended", "03": "closed" } as const;
// 인증키가 섞이지 않는 고정 문구만 담는 오류. 이 문구만 로그에 남긴다.
class NtsError extends Error {}
export function ntsConfigured() {
  return !!process.env.NTS_SERVICE_KEY;
}
export function parseBizStatus(json: unknown, bizNo: string): BizStatus | null {
  if (!json || typeof json !== "object") return null;
  const data = (json as { data?: unknown }).data;
  if (!Array.isArray(data)) return null;
  const row = data.find(
    (r): r is Record<string, unknown> =>
      !!r && typeof r === "object" && (r as { b_no?: unknown }).b_no === bizNo,
  );
  if (!row) return null;
  const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const code = text(row.b_stt_cd);
  // 등록되지 않은 번호는 상태 코드가 비고 tax_type에 안내 문구가 온다.
  if (!code)
    return text(row.tax_type).includes("등록되지 않은")
      ? { state: "unregistered", taxType: "", closedOn: "" }
      : null;
  if (!(code in states)) return null;
  const end = text(row.end_dt);
  return {
    state: states[code as keyof typeof states],
    taxType: text(row.tax_type).slice(0, 40),
    closedOn: /^\d{8}$/.test(end)
      ? `${end.slice(0, 4)}-${end.slice(4, 6)}-${end.slice(6)}`
      : "",
  };
}
export async function fetchBizStatus(
  bizNo: string,
  key: string,
  fetcher: Fetcher = fetch,
): Promise<BizStatus> {
  // 포털이 주는 인코딩된 키와 원문 키를 모두 받는다.
  let decoded = key;
  try {
    decoded = decodeURIComponent(key);
  } catch {
    /* 이미 원문 키다. */
  }
  const url = new URL("https://api.odcloud.kr/api/nts-businessman/v1/status");
  url.searchParams.set("serviceKey", decoded);
  const res = await fetcher(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ b_no: [bizNo] }),
    signal: AbortSignal.timeout(4000),
    cache: "no-store",
  });
  if (!res.ok) throw new NtsError("http " + res.status);
  let json: unknown;
  try {
    json = await res.json();
  } catch (e) {
    // 본문을 받다가 시간 제한에 걸린 경우는 시간 초과로 남긴다.
    if (e instanceof Error && e.name === "TimeoutError") throw e;
    throw new NtsError("not json");
  }
  const value = parseBizStatus(json, bizNo);
  if (!value) throw new NtsError("unexpected response");
  return value;
}
// 국세청 자료는 공개 정보라 번호별로 잠깐 기억해 같은 조회의 반복 호출을 줄인다.
// 연결·인증 실패 뒤에는 1분 동안 호출을 쉬어, 국세청이 느릴 때 화면마다 4초씩 기다리지 않게 한다.
const TTL = 6 * 3600 * 1000,
  MAX = 2000,
  PAUSE = 60 * 1000;
const cache = new Map<string, { expires: number; value: BizStatus }>();
let pausedUntil = 0;
export async function businessStatus(
  bizNo: string,
  fetcher: Fetcher = fetch,
): Promise<BizStatus | null> {
  const key = process.env.NTS_SERVICE_KEY;
  if (!key || !validBizNo(bizNo)) return null;
  const hit = cache.get(bizNo);
  if (hit && hit.expires > Date.now()) return hit.value;
  cache.delete(bizNo);
  if (pausedUntil > Date.now()) return null;
  try {
    const value = await fetchBizStatus(bizNo, key, fetcher);
    if (cache.size >= MAX) cache.delete(cache.keys().next().value!);
    cache.set(bizNo, { expires: Date.now() + TTL, value });
    return value;
  } catch (e) {
    // 요청 주소에 인증키가 있으므로 오류 원문은 남기지 않고 종류만 적는다.
    const reason =
      e instanceof NtsError
        ? e.message
        : e instanceof Error && e.name === "TimeoutError"
          ? "timeout"
          : "network";
    // 한 번호의 응답만 못 읽은 경우는 다른 번호까지 막지 않는다. 연결·인증 문제일 때만 쉰다.
    const pause = reason !== "unexpected response";
    if (pause) pausedUntil = Date.now() + PAUSE;
    console.warn(
      `[nts] status lookup failed: ${reason}${pause ? "; paused 60s" : ""}`,
    );
    return null;
  }
}
export function clearBizStatusCache() {
  cache.clear();
  pausedUntil = 0;
}
