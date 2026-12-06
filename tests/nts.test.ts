import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  businessStatus,
  clearBizStatusCache,
  fetchBizStatus,
  ntsConfigured,
  parseBizStatus,
} from "../src/server/nts";
import { bizNoQuery } from "../src/lib/model";
const BIZ = "2208162517";
const row = (extra: Record<string, unknown> = {}) => ({
  b_no: BIZ,
  b_stt: "계속사업자",
  b_stt_cd: "01",
  tax_type: "부가가치세 일반과세자",
  tax_type_cd: "01",
  end_dt: "",
  ...extra,
});
const ok = (data: unknown[]) =>
  Response.json({ status_code: "OK", request_cnt: 1, data });
beforeEach(() => {
  clearBizStatusCache();
  vi.stubEnv("NTS_SERVICE_KEY", "PRIVATE%2BKEY");
});
afterEach(() => {
  vi.unstubAllEnvs();
});
it("reads active, suspended, closed and unregistered answers", () => {
  expect(parseBizStatus({ data: [row()] }, BIZ)).toEqual({
    state: "active",
    taxType: "부가가치세 일반과세자",
    closedOn: "",
  });
  expect(
    parseBizStatus({ data: [row({ b_stt_cd: "02", b_stt: "휴업자" })] }, BIZ)
      ?.state,
  ).toBe("suspended");
  expect(
    parseBizStatus(
      { data: [row({ b_stt_cd: "03", b_stt: "폐업자", end_dt: "20240331" })] },
      BIZ,
    ),
  ).toMatchObject({ state: "closed", closedOn: "2024-03-31" });
  expect(
    parseBizStatus(
      {
        data: [
          row({
            b_stt: "",
            b_stt_cd: "",
            tax_type: "국세청에 등록되지 않은 사업자등록번호입니다.",
          }),
        ],
      },
      BIZ,
    ),
  ).toEqual({ state: "unregistered", taxType: "", closedOn: "" });
});
it("ignores answers it cannot trust", () => {
  for (const bad of [
    null,
    "text",
    {},
    { data: "x" },
    { data: [] },
    { data: [row({ b_no: "1208147521" })] },
    { data: [row({ b_stt_cd: "09" })] },
    { data: [row({ b_stt_cd: "", tax_type: "" })] },
    { data: [null, 3] },
  ])
    expect(parseBizStatus(bad, BIZ)).toBeNull();
  expect(
    parseBizStatus({ data: [row({ b_stt_cd: "03", end_dt: "2024" })] }, BIZ)
      ?.closedOn,
  ).toBe("");
});
it("posts only the number and decodes the portal key", async () => {
  const fetcher = vi.fn().mockResolvedValue(ok([row()]));
  expect((await fetchBizStatus(BIZ, "a%2Bb", fetcher)).state).toBe("active");
  const [url, init] = fetcher.mock.calls[0] as [URL, RequestInit];
  expect(url.origin + url.pathname).toBe(
    "https://api.odcloud.kr/api/nts-businessman/v1/status",
  );
  expect(url.searchParams.get("serviceKey")).toBe("a+b");
  expect(init.method).toBe("POST");
  expect(JSON.parse(String(init.body))).toEqual({ b_no: [BIZ] });
});
it("caches successes, pauses after a failure and logs no secrets", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const failures = [
    () => Promise.reject(new Error("network PRIVATE+KEY")),
    () => Promise.resolve(new Response("denied", { status: 401 })),
    () => Promise.resolve(new Response("<html>", { status: 200 })),
    () =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.reject(
            Object.assign(new Error("aborted"), { name: "TimeoutError" }),
          ),
      } as unknown as Response),
  ];
  for (const fail of failures) {
    clearBizStatusCache();
    const fetcher = vi.fn().mockImplementationOnce(fail);
    expect(await businessStatus(BIZ, fetcher)).toBeNull();
    // 실패 직후에는 다시 부르지 않는다.
    expect(await businessStatus(BIZ, fetcher)).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);
  }
  expect(warn.mock.calls.map((c) => String(c[0]))).toEqual([
    "[nts] status lookup failed: network; paused 60s",
    "[nts] status lookup failed: http 401; paused 60s",
    "[nts] status lookup failed: not json; paused 60s",
    "[nts] status lookup failed: timeout; paused 60s",
  ]);
  // 한 번호의 응답만 못 읽은 경우는 다른 번호 조회를 막지 않는다.
  clearBizStatusCache();
  warn.mockClear();
  const OTHER = "1208147521";
  const mixed = vi
    .fn()
    .mockResolvedValueOnce(ok([row({ b_stt_cd: "09" })]))
    .mockResolvedValueOnce(ok([row({ b_no: OTHER })]));
  expect(await businessStatus(BIZ, mixed)).toBeNull();
  expect((await businessStatus(OTHER, mixed))?.state).toBe("active");
  expect(String(warn.mock.calls[0][0])).toBe(
    "[nts] status lookup failed: unexpected response",
  );
  clearBizStatusCache();
  expect(JSON.stringify(warn.mock.calls)).not.toContain("PRIVATE");
  // 쉬는 시간이 지나면 다시 부르고, 성공은 기억한다.
  vi.useFakeTimers();
  try {
    const fetcher = vi.fn().mockResolvedValue(ok([row()]));
    vi.advanceTimersByTime(61_000);
    expect((await businessStatus(BIZ, fetcher))?.state).toBe("active");
    expect((await businessStatus(BIZ, fetcher))?.state).toBe("active");
    expect(fetcher).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
    warn.mockRestore();
  }
});
it("stays silent without a key or with an invalid number", async () => {
  const fetcher = vi.fn().mockResolvedValue(ok([row()]));
  expect(await businessStatus("2208162518", fetcher)).toBeNull();
  expect(await businessStatus("220-81-62517", fetcher)).toBeNull();
  vi.stubEnv("NTS_SERVICE_KEY", "");
  expect(ntsConfigured()).toBe(false);
  expect(await businessStatus(BIZ, fetcher)).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();
});
it("does not treat phone numbers that pass the checksum as business numbers", () => {
  expect(bizNoQuery("220-81-62517")).toBe(BIZ);
  expect(bizNoQuery(" 2208162517 ")).toBe(BIZ);
  // 02-1234-5677은 검증식을 통과하지만 유선 전화번호다.
  expect(bizNoQuery("02-1234-5677")).toBeNull();
  expect(bizNoQuery("0212345677")).toBeNull();
  // 080은 제보 전화번호로는 받지 않지만 조회어로 들어올 수 있다.
  expect(bizNoQuery("080-123-4566")).toBeNull();
  expect(bizNoQuery("2208162518")).toBeNull();
  expect(bizNoQuery("대성수산")).toBeNull();
  expect(bizNoQuery("")).toBeNull();
});
