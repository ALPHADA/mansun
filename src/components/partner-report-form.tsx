import Link from "next/link";
import { ActionForm } from "./actions";
import { partnerAmounts, partnerKinds, provinces } from "@/lib/model";
export function PartnerReportForm({ maxMonth }: { maxMonth: string }) {
  return (
    <ActionForm
      endpoint="partner-reports"
      redirect="/partners/:id"
      submitLabel="제보 등록"
    >
      <label>
        상호
        <input
          name="business"
          required
          maxLength={40}
          placeholder="사업자등록증이나 간판의 상호"
        />
      </label>
      <div className="field-pair">
        <label>
          사업자등록번호
          <input
            name="bizNo"
            inputMode="numeric"
            maxLength={12}
            placeholder="000-00-00000"
          />
        </label>
        <label>
          전화번호
          <input
            name="phone"
            inputMode="tel"
            maxLength={13}
            placeholder="거래에 사용한 번호"
          />
        </label>
      </div>
      <p className="form-note">
        사업자등록번호나 전화번호 중 하나는 꼭 입력해주세요. 대표자 이름,
        계좌번호, 주소는 받지 않습니다.
      </p>
      <div className="field-pair">
        <label>
          지역
          <select name="region" required defaultValue="">
            <option value="" disabled>
              선택
            </option>
            {provinces.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <label>
          피해 유형
          <select name="kind" required defaultValue="">
            <option value="" disabled>
              선택
            </option>
            {Object.entries(partnerKinds).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="field-pair">
        <label>
          피해 금액대
          <select name="amountBand" required defaultValue="">
            <option value="" disabled>
              선택
            </option>
            {Object.entries(partnerAmounts).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          발생 시기
          <input
            type="month"
            name="occurredMonth"
            required
            min="2000-01"
            max={maxMonth}
            pattern="\d{4}-\d{2}"
            placeholder="2026-01"
          />
        </label>
      </div>
      <label>
        피해 내용
        <textarea
          name="body"
          required
          minLength={20}
          maxLength={1000}
          rows={8}
          placeholder="언제, 어떤 거래에서, 어떤 일이 있었는지 직접 겪은 사실만 적어주세요."
        />
      </label>
      <p className="form-note">
        욕설·추측·평가는 빼고 사실만 적어주세요. 사람 이름, 전화번호, 계좌번호는
        내용에 적지 마세요.
      </p>
      <label className="check">
        <input type="checkbox" name="agree" required />
        <span>
          직접 겪은 사실이며 거래명세서·이체 내역·문자 등 증빙을 보관하고
          있습니다. 사실과 다른 제보의 법적 책임은 제보한 본인에게 있고,
          운영자가 증빙을 요청하거나 제보를 비공개 처리할 수 있음을
          확인했습니다.{" "}
          <Link href="/terms" target="_blank">
            이용약관
          </Link>
        </span>
      </label>
    </ActionForm>
  );
}
