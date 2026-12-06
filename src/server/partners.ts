import { z } from "zod";
import type { TransactionSql } from "postgres";
import { db } from "./db";
import { AppError, requireAdmin } from "./auth";
import {
  businessKey,
  formatBizNo,
  maskBusiness,
  maskPhone,
  partnerReportSchema,
  type User,
} from "../lib/model";
const uuid = z.string().uuid();
const PAGE = 20;
export const SEARCH_LIMIT = 100;
export const VIEW_LIMIT = 100;
type Row = {
  id: string;
  business: string;
  biz_no: string | null;
  phone: string | null;
  region: string;
  kind: string;
  amount_band: string;
  occurred_month: string;
  body: string;
  created_at: string;
};
// 로그인 회원에게 보이는 형태. 전화번호는 회원에게도 가운데를 가린다.
const memberView = (r: Row) => ({
  id: r.id,
  business: r.business,
  bizNo: r.biz_no ? formatBizNo(r.biz_no) : null,
  phone: r.phone ? maskPhone(r.phone) : null,
  region: r.region,
  kind: r.kind,
  amountBand: r.amount_band,
  occurredMonth: r.occurred_month,
  createdAt: r.created_at,
});
// 비로그인에도 나가는 목록. 원문 상호·번호·내용·제보자는 조회 결과에 싣지 않는다.
export async function partnerList(page = 1) {
  const offset =
    (Math.min(1000, Math.max(1, Math.floor(page) || 1)) - 1) * PAGE;
  const rows = await db()<
    Row[]
  >`SELECT r.id,r.business,r.region,r.kind,r.amount_band,r.occurred_month,r.created_at
 FROM partner_reports r JOIN members m ON m.id=r.author_id
 WHERE NOT r.hidden AND r.deleted_at IS NULL AND NOT m.suspended
 ORDER BY r.created_at DESC,r.id DESC LIMIT ${PAGE + 1} OFFSET ${offset}`;
  return rows.map((r) => ({
    id: r.id,
    business: maskBusiness(r.business),
    region: r.region,
    kind: r.kind,
    amountBand: r.amount_band,
    occurredMonth: r.occurred_month,
    createdAt: r.created_at,
  }));
}
// 사업자등록번호·전화번호·상호가 정확히 일치하는 제보만 찾는다. 부분 검색으로 목록을 훑을 수 없다.
export async function partnerSearch(user: User, query: string) {
  const q = query.trim().slice(0, 60);
  const digits = q.replace(/[-\s]/g, "");
  const numeric = /^\d{9,11}$/.test(digits);
  // 숫자로만 된 상호도 있으므로 번호 모양이어도 상호 열쇠를 함께 비교한다.
  const key = businessKey(q);
  if (key.length < 2)
    throw new AppError(
      "상호 전체(2자 이상)나 사업자등록번호·전화번호 전체를 입력해주세요.",
    );
  const sql = db();
  return await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtext(${"partner-search:" + user.id}))`;
    const [used] =
      await tx`SELECT count(*)::int AS n FROM activity WHERE user_id=${user.id} AND kind='partner_search' AND created_at>now()-interval '1 day'`;
    if (used.n >= SEARCH_LIMIT)
      throw new AppError("하루 조회 한도를 넘었습니다.", 429);
    await tx`INSERT INTO activity(user_id,kind) VALUES(${user.id},'partner_search')`;
    const rows = await tx<
      Row[]
    >`SELECT r.id,r.business,r.biz_no,r.phone,r.region,r.kind,r.amount_band,r.occurred_month,r.created_at
 FROM partner_reports r JOIN members m ON m.id=r.author_id
 WHERE NOT r.hidden AND r.deleted_at IS NULL AND NOT m.suspended
 AND (r.business_key=${key} OR ${numeric} AND (r.biz_no=${digits} OR r.phone=${digits}))
 ORDER BY r.created_at DESC,r.id DESC LIMIT ${PAGE + 1}`;
    // 한 건 더 읽어 결과가 잘렸는지 화면이 알 수 있게 한다.
    return rows.map(memberView);
  });
}
// 남의 제보 상세는 하루에 볼 수 있는 건수를 제한해 목록을 넘기며 원문을 모으지 못하게 한다.
// 같은 제보를 다시 여는 것은 세지 않는다.
export async function partnerDetail(id: string, user: User) {
  if (!uuid.safeParse(id).success) return null;
  return await db().begin((sql) => detail(sql, id, user));
}
async function detail(sql: TransactionSql, id: string, user: User) {
  const [r] = await sql<
    (Row & { own: boolean })[]
  >`SELECT r.id,r.business,r.biz_no,r.phone,r.region,r.kind,r.amount_band,r.occurred_month,r.body,r.created_at,(r.author_id=${user.id}) AS own
 FROM partner_reports r JOIN members m ON m.id=r.author_id
 WHERE r.id=${id} AND NOT r.hidden AND r.deleted_at IS NULL AND NOT m.suspended`;
  if (!r) return null;
  if (!r.own && !user.admin) {
    await sql`SELECT pg_advisory_xact_lock(hashtext(${"partner-view:" + user.id}))`;
    const [seen] =
      await sql`SELECT count(*)::int AS n,coalesce(bool_or(target=${id}),false) AS this FROM activity WHERE user_id=${user.id} AND kind='partner_view' AND created_at>now()-interval '1 day'`;
    if (!seen.this) {
      if (seen.n >= VIEW_LIMIT)
        throw new AppError(
          "하루에 열람할 수 있는 제보 수를 넘었습니다. 내일 다시 확인해주세요.",
          429,
        );
      await sql`INSERT INTO activity(user_id,kind,target) VALUES(${user.id},'partner_view',${id})`;
    }
  }
  const [same] =
    await sql`SELECT count(*)::int AS total,count(DISTINCT r.author_id)::int AS reporters
 FROM partner_reports r JOIN members m ON m.id=r.author_id
 WHERE NOT r.hidden AND r.deleted_at IS NULL AND NOT m.suspended
 AND (r.biz_no=${r.biz_no} OR r.phone=${r.phone})`;
  return {
    ...memberView(r),
    body: r.body,
    own: r.own,
    total: same.total as number,
    reporters: same.reporters as number,
  };
}
// 신고 접수 전에 대상이 공개 중인지 확인한다.
export async function partnerVisible(id: string) {
  const [r] =
    await db()`SELECT r.id FROM partner_reports r JOIN members m ON m.id=r.author_id WHERE r.id=${id} AND NOT r.hidden AND r.deleted_at IS NULL AND NOT m.suspended`;
  return !!r;
}
// 비공개 건을 앞에 둬 새 제보가 쌓여도 복구 버튼이 목록 밖으로 밀리지 않게 한다.
export async function partnerAdmin(user: User) {
  requireAdmin(user);
  return db()`SELECT r.id,r.business,r.biz_no,r.phone,r.region,r.kind,r.amount_band,r.occurred_month,r.body,r.hidden,r.hidden_reason,r.created_at,r.updated_at,
 m.profile->>'business' AS reporter,m.profile->>'contact' AS reporter_contact
 FROM partner_reports r JOIN members m ON m.id=r.author_id WHERE r.deleted_at IS NULL
 ORDER BY r.hidden DESC,r.created_at DESC,r.id DESC LIMIT 100`;
}
export async function mutatePartners(user: User, path: string, input: unknown) {
  const b = z.record(z.string(), z.unknown()).parse(input);
  return await db().begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtext(${"partner:" + user.id}))`;
    const [member] =
      await tx`SELECT suspended FROM members WHERE id=${user.id}`;
    if (!member || member.suspended)
      throw new AppError("로그인이 필요합니다.", 401);
    if (path === "partner-reports/moderate") {
      requireAdmin(user);
      const d = z
        .object({
          id: uuid,
          hidden: z.union([
            z.boolean(),
            z.enum(["true", "false"]).transform((v) => v === "true"),
          ]),
          reason: z.string().trim().max(200).optional(),
        })
        .parse(b);
      if (d.hidden && (d.reason || "").length < 2)
        throw new AppError("비공개 사유를 입력해주세요.");
      const [row] =
        await tx`UPDATE partner_reports SET hidden=${d.hidden},hidden_reason=${d.hidden ? d.reason! : null},updated_at=now() WHERE id=${d.id} AND deleted_at IS NULL AND hidden<>${d.hidden} RETURNING author_id`;
      if (!row) throw new AppError("처리할 제보가 없습니다.", 404);
      await tx`INSERT INTO audit_log(actor_id,action,target,detail) VALUES(${user.id},'partner.moderate',${d.id},${tx.json({ hidden: d.hidden, reason: d.reason || "" })})`;
      // 알림에는 제보 내용이나 사유를 넣지 않는다.
      await tx`INSERT INTO notifications(user_id,title,body,href) VALUES(${row.author_id},'거래 피해 제보 안내',${d.hidden ? "등록한 제보가 운영자 확인으로 비공개 처리되었습니다." : "비공개 처리되었던 제보가 다시 공개되었습니다."},'/partners')`;
      return { ok: true };
    }
    if (path === "partner-reports/delete") {
      const id = uuid.parse(b.id);
      const rows =
        await tx`UPDATE partner_reports SET deleted_at=now(),updated_at=now() WHERE id=${id} AND author_id=${user.id} AND deleted_at IS NULL RETURNING id`;
      if (!rows.length) throw new AppError("삭제할 수 없는 제보입니다.", 403);
      await tx`INSERT INTO audit_log(actor_id,action,target) VALUES(${user.id},'partner.delete',${id})`;
      return { ok: true };
    }
    if (path !== "partner-reports")
      throw new AppError("찾을 수 없습니다.", 404);
    const d = partnerReportSchema.parse(b);
    const bizNo = d.bizNo ?? null,
      phone = d.phone ?? null;
    // 운영자가 비공개한 제보는 지워도 중복으로 본다. 삭제 후 재등록으로 임시조치를 피하지 못하게 한다.
    const [dup] =
      await tx`SELECT id FROM partner_reports WHERE author_id=${user.id} AND (deleted_at IS NULL OR hidden) AND (biz_no=${bizNo} OR phone=${phone}) LIMIT 1`;
    if (dup)
      throw new AppError(
        "같은 거래처에 대해 이미 제보한 내용이 있습니다.",
        409,
      );
    // 삭제한 제보도 한도에 포함해 등록·삭제 반복을 막는다.
    const [rate] =
      await tx`SELECT count(*)::int AS count,coalesce(bool_or(created_at>now()-interval '60 seconds'),false) AS recent FROM partner_reports WHERE author_id=${user.id} AND created_at>now()-interval '1 day'`;
    if (rate.recent || rate.count >= 3)
      throw new AppError(
        "잠시 후 다시 제보해주세요. 제보는 하루 3건까지 등록할 수 있습니다.",
        429,
      );
    const [row] =
      await tx`INSERT INTO partner_reports(author_id,business,business_key,biz_no,phone,region,kind,amount_band,occurred_month,body)
 VALUES(${user.id},${d.business},${businessKey(d.business)},${bizNo},${phone},${d.region},${d.kind},${d.amountBand},${d.occurredMonth},${d.body}) RETURNING id`;
    await tx`INSERT INTO audit_log(actor_id,action,target) VALUES(${user.id},'partner.create',${row.id})`;
    return { id: row.id as string };
  });
}
