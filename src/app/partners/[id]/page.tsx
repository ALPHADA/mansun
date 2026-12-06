import { notFound } from "next/navigation";
import { AppError, currentUser } from "@/server/auth";
import { partnerDetail } from "@/server/partners";
import { businessStatus } from "@/server/nts";
import { BizStatus } from "@/components/biz-status";
import { Back, LoginGate } from "@/components/ui";
import { Action, Report } from "@/components/actions";
import {
  partnerAmounts,
  partnerKinds,
  type PartnerAmount,
  type PartnerKind,
} from "@/lib/model";
export const metadata = { title: "거래 피해 제보" };
export default async function PartnerReport({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params,
    u = await currentUser();
  if (!u)
    return (
      <LoginGate
        next={`/partners/${id}`}
        message="로그인하고 제보 내용을 확인하세요"
      />
    );
  let r;
  try {
    r = await partnerDetail(id, u);
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    return (
      <div className="narrow">
        <Back href="/partners" label="거래 피해 제보" />
        <p className="notice error" role="alert">
          {e.message}
        </p>
      </div>
    );
  }
  if (!r) notFound();
  const status = r.bizNo
    ? await businessStatus(r.bizNo.replace(/-/g, ""))
    : null;
  return (
    <div className="narrow">
      <Back href="/partners" label="거래 피해 제보" />
      <article className="board-post">
        <h1>{r.business}</h1>
        <dl className="partner-facts">
          {r.bizNo && (
            <>
              <dt>사업자등록번호</dt>
              <dd>{r.bizNo}</dd>
            </>
          )}
          {r.phone && (
            <>
              <dt>전화번호</dt>
              <dd>{r.phone}</dd>
            </>
          )}
          <dt>지역</dt>
          <dd>{r.region}</dd>
          <dt>피해 유형</dt>
          <dd>{partnerKinds[r.kind as PartnerKind]}</dd>
          <dt>피해 금액대</dt>
          <dd>{partnerAmounts[r.amountBand as PartnerAmount]}</dd>
          <dt>발생 시기</dt>
          <dd>{r.occurredMonth}</dd>
          <dt>등록일</dt>
          <dd>
            {new Date(r.createdAt).toLocaleDateString("ko-KR", {
              timeZone: "Asia/Seoul",
            })}
          </dd>
        </dl>
        {status && r.bizNo && <BizStatus bizNo={r.bizNo} status={status} />}
        <div className="board-body">{r.body}</div>
        <p className="notice subtle">
          같은 사업자등록번호나 전화번호로 등록된 제보는 이 글을 포함해{" "}
          {r.total}건(제보 회원 {r.reporters}명)입니다. 제보는 회원의 주장이며
          운영자가 사실 여부를 보증하지 않습니다.
        </p>
        {r.own ? (
          <Action
            endpoint="partner-reports/delete"
            payload={{ id }}
            to="/partners"
            confirmMessage="제보를 삭제할까요? 삭제한 제보는 되돌릴 수 없습니다."
          >
            내 제보 삭제
          </Action>
        ) : (
          <Report id={id} kind="partner_report" label="소명·삭제 요청 / 신고" />
        )}
      </article>
    </div>
  );
}
