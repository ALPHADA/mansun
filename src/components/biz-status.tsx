import type { BizStatus as Status } from "@/server/nts";
const labels = {
  active: "계속사업자",
  suspended: "휴업 중",
  closed: "폐업",
  unregistered: "국세청에 등록되지 않은 번호",
} as const;
// 국세청이 알려 준 현재 등록 상태. 제보와는 별개인 공식 자료임을 문구로 구분한다.
export function BizStatus({
  bizNo,
  status,
}: {
  bizNo: string;
  status: Status;
}) {
  return (
    <p className={"biz-status biz-status-" + status.state}>
      <strong>
        국세청 등록 상태: {labels[status.state]}
        {status.state === "closed" &&
          status.closedOn &&
          ` (폐업일 ${status.closedOn})`}
      </strong>
      <span>
        사업자등록번호 {bizNo}
        {status.taxType && ` · ${status.taxType}`} · 조회 시점 기준이며 회원
        제보와 무관한 국세청 공개 자료입니다.
      </span>
    </p>
  );
}
