import Link from "next/link";
import { AppError, currentUser } from "@/server/auth";
import { partnerList, partnerSearch } from "@/server/partners";
import { businessStatus } from "@/server/nts";
import { BizStatus } from "@/components/biz-status";
import { Heading, LoginGate } from "@/components/ui";
import {
  partnerAmounts,
  partnerKinds,
  bizNoQuery,
  formatBizNo,
  type PartnerAmount,
  type PartnerKind,
} from "@/lib/model";
export const metadata = { title: "거래 피해 제보" };
const day = (s: string) =>
  new Date(s).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" });
function Summary({
  r,
}: {
  r: {
    business: string;
    region: string;
    kind: string;
    amountBand: string;
    occurredMonth: string;
    createdAt: string;
  };
}) {
  const amount = partnerAmounts[r.amountBand as PartnerAmount];
  return (
    <>
      <h2>
        {r.business} · {partnerKinds[r.kind as PartnerKind]}
      </h2>
      <span className="board-meta">
        {r.region}
        {r.amountBand !== "none" && ` · ${amount}`} · 발생 {r.occurredMonth} ·
        등록 {day(r.createdAt)}
      </span>
    </>
  );
}
export default async function Partners({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const p = await searchParams,
    q = typeof p.q === "string" ? p.q.trim().slice(0, 60) : "",
    page =
      typeof p.page === "string" && /^\d+$/.test(p.page)
        ? Math.min(1000, Math.max(1, Number(p.page)))
        : 1;
  const user = await currentUser();
  let found: Awaited<ReturnType<typeof partnerSearch>> | null = null,
    searchError = "";
  if (user && q)
    try {
      found = await partnerSearch(user, q);
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      searchError = e.message;
    }
  // 조회가 한도 안에서 성공했고 조회어가 유효한 사업자등록번호일 때만 국세청 상태를 함께 보여준다.
  const bizNo = found ? bizNoQuery(q) : null;
  const [status, rows] = await Promise.all([
    bizNo ? businessStatus(bizNo) : null,
    partnerList(page),
  ]);
  return (
    <>
      <Heading
        title="거래 피해 제보"
        description="미수금·노쇼 같은 거래 피해를 회원끼리 알리고, 거래 전에 상대를 조회합니다."
        action={
          <Link className="button" href="/partners/new">
            제보하기
          </Link>
        }
      />
      <div className="notice">
        제보는 회원이 직접 올린 주장이며 운영자가 사실 여부를 보증하지 않습니다.
        거래 판단의 참고로만 사용해주세요. 사실과 다른 제보는 로그인 후 해당
        제보에서 소명하거나 삭제를 요청할 수 있습니다.
      </div>
      {user ? (
        <form className="board-search">
          <label>
            거래처 조회
            <input
              name="q"
              defaultValue={q}
              maxLength={60}
              required
              placeholder="상호 전체, 사업자등록번호 또는 전화번호"
            />
          </label>
          <button className="button">조회</button>
        </form>
      ) : (
        <LoginGate
          compact
          next="/partners"
          message="로그인하면 상호·사업자등록번호·전화번호로 조회할 수 있습니다"
        />
      )}
      {searchError && (
        <p className="notice error" role="alert">
          {searchError}
        </p>
      )}
      {found && (
        <section className="partner-result" aria-label="조회 결과">
          <h2>
            조회 결과 {found.length > 20 ? "20건 이상" : `${found.length}건`}
          </h2>
          {status && bizNo && (
            <BizStatus bizNo={formatBizNo(bizNo)} status={status} />
          )}
          {found.length > 20 && (
            <p className="notice subtle">
              최근 20건만 보여드립니다. 같은 상호가 많으면 사업자등록번호나
              전화번호로 조회해주세요.
            </p>
          )}
          {!found.length && (
            <p className="notice subtle">
              정확히 일치하는 제보가 없습니다. 제보가 없다는 것이 거래 안전을
              뜻하지는 않습니다.
            </p>
          )}
          <div className="board-list">
            {found.slice(0, 20).map((r) => (
              <article key={r.id}>
                <Link href={"/partners/" + r.id} prefetch={false}>
                  <Summary r={r} />
                  <span className="board-meta">
                    {[
                      r.bizNo && `사업자 ${r.bizNo}`,
                      r.phone && `전화 ${r.phone}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </Link>
              </article>
            ))}
          </div>
        </section>
      )}
      <section aria-label="최근 제보">
        <h2 className="partner-title">최근 제보</h2>
        {!user && (
          <p className="muted">
            상호는 가려서 보여드립니다. 전체 내용은 로그인한 회원만 볼 수
            있습니다.
          </p>
        )}
        <div className="board-list">
          {rows.slice(0, 20).map((r) => (
            <article key={r.id}>
              {user ? (
                <Link href={"/partners/" + r.id} prefetch={false}>
                  <Summary r={r} />
                </Link>
              ) : (
                <Summary r={r} />
              )}
            </article>
          ))}
        </div>
        {!rows.length && <p className="notice">등록된 제보가 없습니다.</p>}
        <nav className="board-pagination" aria-label="제보 목록 페이지">
          {page > 1 && <Link href={`/partners?page=${page - 1}`}>이전</Link>}
          <span>{page}페이지</span>
          {rows.length > 20 && page < 1000 && (
            <Link href={`/partners?page=${page + 1}`}>다음</Link>
          )}
        </nav>
      </section>
    </>
  );
}
