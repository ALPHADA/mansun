import { currentUser } from "@/server/auth";
import { PartnerReportForm } from "@/components/partner-report-form";
import { Back, Heading, LoginGate } from "@/components/ui";
import { kstDay } from "@/lib/model";
export const metadata = { title: "거래 피해 제보하기" };
export default async function NewPartnerReport() {
  const u = await currentUser();
  if (!u)
    return (
      <LoginGate
        next="/partners/new"
        message="로그인하고 거래 피해를 제보하세요"
      />
    );
  return (
    <div className="narrow">
      <Back href="/partners" label="거래 피해 제보" />
      <Heading
        title="거래 피해 제보하기"
        description="다른 회원이 같은 피해를 겪지 않도록 직접 겪은 사실을 알려주세요."
      />
      <div className="notice">
        제보는 등록 즉시 로그인한 회원에게 공개됩니다. 제보자는 화면에 표시되지
        않지만 운영자는 확인할 수 있습니다. 등록한 제보는 고칠 수 없고 삭제만 할
        수 있습니다.
      </div>
      <PartnerReportForm maxMonth={kstDay().slice(0, 7)} />
    </div>
  );
}
