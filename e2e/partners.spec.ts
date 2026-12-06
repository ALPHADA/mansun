import { test, expect, type BrowserContext } from "@playwright/test";
import postgres from "postgres";
import { readFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
const sql = postgres("postgres://localhost:5432/mansun_market_e2e_test", {
  onnotice: () => {},
});
const token = randomUUID();
const business = "검증수산" + token.slice(0, 6);
let ownerId: string;
test.beforeAll(async () => {
  await sql.unsafe(await readFile("scripts/schema.sql", "utf8"));
  const [owner] =
    await sql`INSERT INTO members(phone,role,profile) VALUES(NULL,'buyer',${sql.json({ name: "PARTNER_PRIVATE_NAME", business: "PARTNER_PRIVATE_BUSINESS", contact: "01098764322", region: "부산", interests: { regions: [], species: [] } })}) RETURNING id`;
  ownerId = owner.id;
  await sql`INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(${createHash("sha256").update(token).digest("hex")},${ownerId},now()+interval '1 hour')`;
});
test.afterAll(async () => {
  try {
    if (ownerId) {
      await sql.begin(async (tx) => {
        await tx`DELETE FROM audit_log WHERE actor_id=${ownerId}`;
        await tx`DELETE FROM partner_reports WHERE author_id=${ownerId}`;
        await tx`DELETE FROM sessions WHERE user_id=${ownerId}`;
        await tx`DELETE FROM activity WHERE user_id=${ownerId}`;
        await tx`DELETE FROM members WHERE id=${ownerId}`;
      });
    }
  } finally {
    await sql.end();
  }
});
const signIn = (context: BrowserContext) =>
  context.addCookies([
    {
      name: "mansun_session",
      value: token,
      domain: "localhost",
      path: "/",
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
test("members report and look up a trading partner; guests only see a masked list", async ({
  page,
  context,
  request,
}) => {
  const anonymousWrite = await request.post("/api/v1/partner-reports", {
    headers: { origin: "http://localhost:3006" },
    data: { business },
  });
  expect(anonymousWrite.status()).toBe(401);
  await page.goto("/partners/new");
  await expect(
    page.getByText("로그인하고 거래 피해를 제보하세요"),
  ).toBeVisible();
  await signIn(context);
  await page.reload();
  await page.getByLabel("상호", { exact: true }).fill(business);
  await page.getByLabel("사업자등록번호", { exact: true }).fill("220-81-62517");
  await page.getByLabel("전화번호", { exact: true }).fill("051-555-0199");
  await page.locator('select[name="region"]').selectOption("부산");
  await page.locator('select[name="kind"]').selectOption("unpaid");
  await page.locator('select[name="amountBand"]').selectOption("1m5m");
  await page.getByLabel("발생 시기", { exact: true }).fill("2026-01");
  await page
    .getByLabel("피해 내용", { exact: true })
    .fill(
      "<script>window.PARTNER_XSS=true</script> 납품 대금을 석 달째 받지 못했습니다.",
    );
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "제보 등록", exact: true }).click();
  await page.waitForURL(/\/partners\/[0-9a-f-]+$/);
  const id = page.url().split("/").pop()!;
  expect(await page.evaluate(() => "PARTNER_XSS" in window)).toBe(false);
  await expect(page.getByRole("heading", { name: business })).toBeVisible();
  await expect(page.getByText("220-81-62517")).toBeVisible();
  await expect(page.getByText("051-****-0199")).toBeVisible();
  await expect(page.getByText("0515550199")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "내 제보 삭제" }),
  ).toBeVisible();
  await page.setViewportSize({ width: 320, height: 740 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
  ).toBe(false);
  await page.goto("/partners");
  await page.getByLabel("거래처 조회", { exact: true }).fill("2208162517");
  await page.getByRole("button", { name: "조회", exact: true }).click();
  await expect(page.locator(".partner-result")).toContainText(business);
  await page.goto("/partners?q=" + encodeURIComponent(business.slice(0, 3)));
  await expect(page.locator(".partner-result")).toContainText("조회 결과 0건");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
  ).toBe(false);
  await context.clearCookies();
  await page.goto("/partners?q=2208162517");
  await expect(page.locator(".partner-result")).toHaveCount(0);
  await expect(page.getByLabel("거래처 조회")).toHaveCount(0);
  // 조회어는 방문자 본인이 넣은 값이라 주소에 남는다. 원문 노출 검사는 조회어 없는 목록에서 한다.
  await page.goto("/partners");
  await expect(page.locator(".board-list")).toContainText("검○○");
  const html = await page.content();
  for (const secret of [
    business,
    "2208162517",
    "62517",
    "0199",
    "PARTNER_PRIVATE",
    ownerId,
  ])
    expect(html).not.toContain(secret);
  await page.goto("/partners/" + id);
  await expect(
    page.getByText("로그인하고 제보 내용을 확인하세요"),
  ).toBeVisible();
  expect(await page.content()).not.toContain(business);
});
