import { beforeAll, beforeEach, afterAll, it, expect, vi } from "vitest";
import { readFile } from "node:fs/promises";
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
    set: () => {},
    delete: () => {},
  }),
}));
import { db } from "../src/server/db";
import {
  businessKey,
  bizNoSchema,
  kstDay,
  maskBusiness,
  maskPhone,
  partnerPhoneSchema,
  partnerReportSchema,
  profileSchema,
  validBizNo,
  type User,
} from "../src/lib/model";
import { mutate } from "../src/server/mutations";
import { adminData } from "../src/server/queries";
import { runJobs } from "../src/server/jobs";
import {
  partnerAdmin,
  partnerDetail,
  partnerList,
  partnerSearch,
  SEARCH_LIMIT,
  VIEW_LIMIT,
} from "../src/server/partners";
import { POST } from "../src/app/api/v1/[...path]/route";
let owner: User, other: User, admin: User;
const BIZ = "2208162517",
  PHONE = "01055512345",
  NAME = "대성수산",
  BODY = "작년 가을 꽃게 납품 대금을 석 달째 받지 못했습니다 SECRET_BODY";
const input = (extra: Record<string, unknown> = {}) => ({
  business: NAME,
  bizNo: "220-81-62517",
  phone: "010-5551-2345",
  region: "부산",
  kind: "unpaid",
  amountBand: "1m5m",
  occurredMonth: "2026-01",
  body: BODY,
  agree: "on",
  ...extra,
});
const create = async (u: User = owner, extra: Record<string, unknown> = {}) => {
  const r = await mutate(u, "partner-reports", input(extra));
  if (!("id" in r) || !r.id) throw new Error("Expected created report id");
  return String(r.id);
};
const age = (interval: string) =>
  db().unsafe(
    `UPDATE partner_reports SET created_at=created_at-interval '${interval}'`,
  );
beforeAll(async () => {
  await db().unsafe(await readFile("scripts/schema.sql", "utf8"));
});
beforeEach(async () => {
  await db().unsafe("TRUNCATE members CASCADE");
  const users = [];
  for (let i = 0; i < 3; i++) {
    const profile = profileSchema.parse({
      name: "PRIVATE_NAME",
      business: "PRIVATE_BUSINESS",
      industry: "수산물",
      region: "부산",
      contact: "0109900881" + i,
    });
    const [u] = await db()<
      User[]
    >`INSERT INTO members(phone,role,profile,admin) VALUES(${"0109900881" + i},'buyer',${db().json(profile)},${i === 2}) RETURNING *`;
    users.push(u);
  }
  [owner, other, admin] = users;
});
afterAll(async () => {
  await db().end();
});
it("validates and normalizes identifiers", () => {
  expect(validBizNo(BIZ)).toBe(true);
  expect(validBizNo("2208162518")).toBe(false);
  expect(bizNoSchema.parse("220-81-62517")).toBe(BIZ);
  expect(partnerPhoneSchema.parse("051-123-4567")).toBe("0511234567");
  expect(partnerPhoneSchema.parse("02 123 4567")).toBe("021234567");
  expect(partnerPhoneSchema.safeParse("12345").success).toBe(false);
  expect(maskBusiness(NAME)).toBe("대○○");
  expect(maskBusiness("대")).toBe("대○○");
  expect(maskBusiness("(주)동해물산")).toBe("동○○");
  expect(maskBusiness("㈜ 동해물산")).toBe("동○○");
  expect(maskBusiness("주식회사 동해물산")).toBe("동○○");
  expect(maskBusiness("[동해] 물산")).toBe("동○○");
  expect(maskBusiness("(사)한국수산")).toBe("한○○");
  expect(maskBusiness("( 주 )동해물산")).toBe("동○○");
  expect(maskBusiness("동해물산(주)")).toBe("동○○");
  expect(businessKey("(합)동해 물산")).toBe("동해물산");
  expect(maskPhone(PHONE)).toBe("010-****-2345");
  expect(maskPhone("021234567")).toBe("02-****-4567");
  expect(businessKey("(주) 대성 수산")).toBe(businessKey("주식회사대성수산"));
  expect(businessKey("㈜Daesung")).toBe("daesung");
  const bad = (extra: Record<string, unknown>) =>
    partnerReportSchema.safeParse(input(extra)).success;
  expect(bad({})).toBe(true);
  expect(bad({ bizNo: "", phone: "" })).toBe(false);
  expect(bad({ bizNo: "", phone: PHONE })).toBe(true);
  expect(bad({ bizNo: "1234567890" })).toBe(false);
  expect(bad({ region: "평양" })).toBe(false);
  expect(bad({ kind: "fraud" })).toBe(false);
  expect(bad({ occurredMonth: "2999-01" })).toBe(false);
  expect(bad({ occurredMonth: kstDay().slice(0, 7) })).toBe(true);
  expect(bad({ body: "짧은 내용" })).toBe(false);
  for (const leak of [
    "연락처 010-1234-5678 입니다",
    "연락처 010 1234 5678",
    "가게 02.123.4567",
    "０１０１２３４５６７８",
    "계좌 110-234-567890",
    "계좌 1002345678901",
    "계좌 110 234 567890",
    "계좌 110.234.567890",
    "연락처 010 - 1234 - 5678",
    "2025-10-12 010 1234 5678",
    "입금 01012345678원",
    "연락처 010-1234-5678 개인 번호입니다",
    "010-1234-5678 미수금",
    "010-1234-5678만 남김",
    "계좌 110-234-567890 원래",
    "계좌 1234-56-789012 로 입금",
    "123456-04-123456",
    "123-456789-01-234",
    "9002-12-345678",
    "2025-10-12-345678",
    "연락처 010 2025-10-12",
    "010 2025.10.12",
    "010 2025. 10. 12.",
    "123456 2025-10-12",
    "051)123-4567",
    "(051)123-4567",
    "010)1234-5678",
    "010ㅡ1234ㅡ5678",
    "010–1234–5678",
    "010~1234~5678",
    "010_1234_5678",
    "010·1234·5678",
    "010*1234*5678",
    "010:1234:5678",
    "계좌 110_234_567890",
  ])
    expect(bad({ body: BODY + " " + leak })).toBe(false);
  for (const fine of [
    "2025.10.12 1,500,000원 납품",
    "2025-10-12 300만원 납품",
    "10월 12일 꽃게 20상자 3,200,000원",
    "2025년 10월 12일 15kg 20박스 4500000원",
    "1차 120만원, 2차 80만원 모두 미지급",
    "2025. 10. 12. 납품, 2025. 11. 30. 까지 미지급",
    "2025-10-12 납품 2025-11-30 약속 1,500,000 미지급",
    "2025.10.12 300 상자 중 120 상자 대금 4500000 미수금",
    "25.10.12 300상자 납품",
    "2025. 10. 12. 300상자 납품",
    "2025. 10. 12. 15kg 1,500,000원",
    "10/12 1500000원 미수",
    "2025.10.12-2025.11.30 납품분",
    "2025.10.12~2025.11.30 납품분 1,500,000원",
    "(2025-10-12) 300상자, 단가 45,000원",
  ])
    expect(bad({ body: BODY + " " + fine })).toBe(true);
  expect(bad({ business: "대성수산 010-5551-2345" })).toBe(false);
  expect(bad({ business: "대성수산 220-81-62517" })).toBe(false);
  expect(bad({ business: "대성 051 123 4567" })).toBe(false);
  expect(bad({ business: "365 247 365" })).toBe(true);
  expect(bad({ business: "7942수산" })).toBe(true);
  expect(bad({ agree: undefined })).toBe(false);
  expect(bad({ agree: "false" })).toBe(false);
});
it("keeps original identifiers, body and reporter out of the public list", async () => {
  const id = await create();
  const list = await partnerList();
  expect(list).toHaveLength(1);
  expect(list[0]).toMatchObject({ id, business: "대○○", region: "부산" });
  const encoded = JSON.stringify(list);
  for (const secret of [
    NAME,
    "성수산",
    BIZ,
    "62517",
    PHONE,
    "2345",
    "SECRET_BODY",
    "PRIVATE_NAME",
    "PRIVATE_BUSINESS",
    owner.id,
  ])
    expect(encoded).not.toContain(secret);
});
it("rejects anonymous writes at the API", async () => {
  const res = await POST(
    new Request("http://localhost:3005/api/v1/partner-reports", {
      method: "POST",
      headers: {
        origin: "http://localhost:3005",
        "content-type": "application/json",
      },
      body: JSON.stringify(input()),
    }),
    { params: Promise.resolve({ path: ["partner-reports"] }) },
  );
  expect(res.status).toBe(401);
  expect(await partnerList()).toHaveLength(0);
});
it("searches by exact identifier only and never returns the reporter", async () => {
  const id = await create();
  for (const q of [
    BIZ,
    "220-81-62517",
    PHONE,
    "010-5551-2345",
    NAME,
    "대성 수산",
    "(주)대성수산",
  ]) {
    const found = await partnerSearch(other, q);
    expect(found.map((r) => r.id)).toEqual([id]);
  }
  const [hit] = await partnerSearch(other, BIZ);
  expect(hit).toMatchObject({
    business: NAME,
    bizNo: "220-81-62517",
    phone: "010-****-2345",
  });
  const encoded = JSON.stringify(hit);
  for (const secret of [PHONE, owner.id, "PRIVATE_BUSINESS", "SECRET_BODY"])
    expect(encoded).not.toContain(secret);
  for (const q of [
    "대성",
    "성수산",
    "대성수산물",
    "0105551234",
    "220816251",
    "1234",
  ])
    expect(await partnerSearch(other, q)).toHaveLength(0);
  for (const q of ["대", "%", "1", "   "])
    await expect(partnerSearch(other, q)).rejects.toMatchObject({
      status: 400,
    });
  const [used] =
    await db()`SELECT count(*)::int AS n FROM activity WHERE user_id=${other.id} AND kind='partner_search'`;
  expect(used.n).toBe(14);
});
it("finds businesses whose name is only digits", async () => {
  const short = await create(owner, { business: "7942", bizNo: "" });
  await age("2 minutes");
  const long = await create(owner, {
    business: "365 247 365",
    bizNo: "",
    phone: "0511234567",
  });
  expect((await partnerSearch(other, "7942")).map((r) => r.id)).toEqual([
    short,
  ]);
  expect((await partnerSearch(other, "365247365")).map((r) => r.id)).toEqual([
    long,
  ]);
});
it("caps how many other members' reports can be opened per day", async () => {
  const id = await create();
  await age("2 minutes");
  const second = await create(owner, { bizNo: "", phone: "0511234567" });
  const views = async (u: User) =>
    (
      await db()`SELECT count(*)::int AS n FROM activity WHERE user_id=${u.id} AND kind='partner_view'`
    )[0].n;
  await partnerDetail(id, other);
  await partnerDetail(id, other);
  expect(await views(other)).toBe(1);
  await partnerDetail(id, owner);
  await partnerDetail(id, admin);
  expect(await views(owner)).toBe(0);
  expect(await views(admin)).toBe(0);
  await db()`INSERT INTO activity(user_id,kind,target) SELECT ${other.id},'partner_view',gen_random_uuid()::text FROM generate_series(1,${VIEW_LIMIT - 1})`;
  await expect(partnerDetail(second, other)).rejects.toMatchObject({
    status: 429,
  });
  expect(await partnerDetail(id, other)).toBeTruthy();
  expect(await partnerDetail("not-a-uuid", other)).toBeNull();
  expect(await views(other)).toBe(VIEW_LIMIT);
});
it("limits daily searches per member", async () => {
  await create();
  await db()`INSERT INTO activity(user_id,kind) SELECT ${other.id},'partner_search' FROM generate_series(1,${SEARCH_LIMIT - 1})`;
  expect(await partnerSearch(other, BIZ)).toHaveLength(1);
  await expect(partnerSearch(other, BIZ)).rejects.toMatchObject({
    status: 429,
  });
  expect(await partnerSearch(owner, BIZ)).toHaveLength(1);
});
it("shows members the detail with a masked phone and match counts", async () => {
  const id = await create();
  await create(other, { bizNo: "", business: "대성 수산" });
  await create(admin, { phone: "", bizNo: BIZ });
  const mine = await partnerDetail(id, owner);
  expect(mine).toMatchObject({
    own: true,
    business: NAME,
    phone: "010-****-2345",
    total: 3,
    reporters: 3,
  });
  const theirs = await partnerDetail(id, other);
  expect(theirs?.own).toBe(false);
  expect(theirs?.body).toContain("SECRET_BODY");
  const encoded = JSON.stringify(theirs);
  for (const secret of [PHONE, owner.id, "PRIVATE_BUSINESS"])
    expect(encoded).not.toContain(secret);
  expect(await partnerDetail("not-a-uuid", other)).toBeNull();
});
it("enforces duplicate, interval and daily limits", async () => {
  await create();
  await expect(create()).rejects.toMatchObject({ status: 409 });
  await expect(
    create(owner, { bizNo: "", phone: PHONE, business: "다른이름" }),
  ).rejects.toMatchObject({ status: 409 });
  const next = { bizNo: "", phone: "0511234567", business: "다른상회" };
  await expect(create(owner, next)).rejects.toMatchObject({ status: 429 });
  await age("2 minutes");
  await create(owner, next);
  await age("2 minutes");
  const third = await create(owner, { ...next, phone: "0511234568" });
  await age("2 minutes");
  await expect(
    create(owner, { ...next, phone: "0511234569" }),
  ).rejects.toMatchObject({ status: 429 });
  // 삭제해도 하루 한도는 돌아오지 않는다.
  await mutate(owner, "partner-reports/delete", { id: third });
  await expect(
    create(owner, { ...next, phone: "0511234569" }),
  ).rejects.toMatchObject({ status: 429 });
  await age("1 day");
  await create(owner, { ...next, phone: "0511234568" });
  await create(other);
});
it("lets only the reporter delete and blocks suspended members", async () => {
  const id = await create();
  await expect(
    mutate(other, "partner-reports/delete", { id }),
  ).rejects.toMatchObject({ status: 403 });
  await expect(
    mutate(owner, "partner-reports/unknown", { id }),
  ).rejects.toMatchObject({ status: 404 });
  await db()`UPDATE members SET suspended=true WHERE id=${owner.id}`;
  expect(await partnerList()).toHaveLength(0);
  expect(await partnerSearch(other, BIZ)).toHaveLength(0);
  expect(await partnerDetail(id, other)).toBeNull();
  await expect(
    mutate(owner, "partner-reports/delete", { id }),
  ).rejects.toMatchObject({ status: 401 });
  await db()`UPDATE members SET suspended=false WHERE id=${owner.id}`;
  await mutate(owner, "partner-reports/delete", { id });
  expect(await partnerList()).toHaveLength(0);
  expect(await partnerDetail(id, owner)).toBeNull();
  await expect(
    mutate(owner, "partner-reports/delete", { id }),
  ).rejects.toMatchObject({ status: 403 });
  expect(await partnerAdmin(admin)).toHaveLength(0);
});
it("lets operators hide and restore with a reason, audit trail and generic notice", async () => {
  const id = await create();
  await expect(
    mutate(other, "partner-reports/moderate", {
      id,
      hidden: true,
      reason: "x",
    }),
  ).rejects.toMatchObject({ status: 403 });
  await expect(partnerAdmin(other)).rejects.toMatchObject({ status: 403 });
  await expect(
    mutate(admin, "partner-reports/moderate", { id, hidden: "true" }),
  ).rejects.toMatchObject({ status: 400 });
  await mutate(admin, "partner-reports/moderate", {
    id,
    hidden: "true",
    reason: "당사자 소명 접수",
  });
  expect(await partnerList()).toHaveLength(0);
  expect(await partnerSearch(other, BIZ)).toHaveLength(0);
  expect(await partnerDetail(id, owner)).toBeNull();
  await expect(
    mutate(other, "reports", {
      kind: "partner_report",
      id,
      reason: "숨긴 제보 신고",
    }),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    mutate(admin, "partner-reports/moderate", {
      id,
      hidden: true,
      reason: "중복 처리",
    }),
  ).rejects.toMatchObject({ status: 404 });
  // 비공개된 제보를 지우고 같은 번호로 다시 올려 임시조치를 피할 수 없다.
  await age("2 days");
  const evaded = await create(owner, { bizNo: "", phone: "0511239999" });
  await mutate(admin, "partner-reports/moderate", {
    id: evaded,
    hidden: true,
    reason: "당사자 소명 접수",
  });
  await mutate(owner, "partner-reports/delete", { id: evaded });
  await age("2 days");
  await expect(
    create(owner, { bizNo: "", phone: "0511239999" }),
  ).rejects.toMatchObject({ status: 409 });
  const [row] = await partnerAdmin(admin);
  expect(row).toMatchObject({
    hidden: true,
    hidden_reason: "당사자 소명 접수",
    reporter: "PRIVATE_BUSINESS",
  });
  await mutate(admin, "partner-reports/moderate", { id, hidden: false });
  expect(await partnerList()).toHaveLength(1);
  const audit =
    await db()`SELECT action,detail FROM audit_log WHERE target=${id} ORDER BY id`;
  expect(audit.map((a) => a.action)).toEqual([
    "partner.create",
    "partner.moderate",
    "partner.moderate",
  ]);
  expect(audit[1].detail).toMatchObject({ hidden: true });
  const notes =
    await db()`SELECT body,href FROM notifications WHERE user_id=${owner.id} ORDER BY created_at`;
  // 처음 제보의 비공개·복구 2건과 재등록 차단 검증용 제보의 비공개 1건.
  expect(notes).toHaveLength(3);
  for (const n of notes) {
    expect(n.href).toBe("/partners");
    expect(n.body).not.toContain(NAME);
    expect(n.body).not.toContain("소명");
  }
});
it("routes rebuttals through the existing report inbox", async () => {
  const id = await create();
  await mutate(other, "reports", {
    kind: "partner_report",
    id,
    reason: "당사자입니다. 대금은 이미 지급했습니다.",
  });
  const { reports } = await adminData();
  expect(reports).toHaveLength(1);
  expect(reports[0]).toMatchObject({
    kind: "partner_report",
    target_id: id,
    partner_business: NAME,
    partner_hidden: false,
    partner_reporter: "PRIVATE_BUSINESS",
    partner_reporter_contact: owner.profile.contact,
  });
});
it("purges deleted reports and old search logs after the retention period", async () => {
  const kept = await create();
  const gone = await create(other);
  await mutate(other, "partner-reports/delete", { id: gone });
  await partnerSearch(owner, BIZ);
  const hiddenOld = await create(admin);
  await age("2 minutes");
  const hiddenNew = await create(admin, { bizNo: "", phone: "0511234567" });
  for (const id of [hiddenOld, hiddenNew])
    await mutate(admin, "partner-reports/moderate", {
      id,
      hidden: true,
      reason: "증빙 미제출",
    });
  await partnerDetail(kept, other);
  await db()`UPDATE partner_reports SET deleted_at=now()-interval '366 days' WHERE id=${gone}`;
  await db()`UPDATE partner_reports SET updated_at=now()-interval '366 days' WHERE id IN ${db()([hiddenOld, kept])}`;
  await db()`UPDATE activity SET created_at=now()-interval '31 days' WHERE kind IN('partner_search','partner_view')`;
  await runJobs();
  const rows = await db()`SELECT id FROM partner_reports ORDER BY created_at`;
  expect(rows.map((r) => r.id).sort()).toEqual([kept, hiddenNew].sort());
  const [left] =
    await db()`SELECT count(*)::int AS n FROM activity WHERE kind IN('partner_search','partner_view')`;
  expect(left.n).toBe(0);
});
