import { dataStatus, sourceNames } from "@/server/marine/queries";
import Link from "next/link";
import { boardAdmin } from "@/server/board";
import { partnerAdmin } from "@/server/partners";
import { ntsConfigured, ntsSource } from "@/server/nts";
import { officialSyncStatus } from "@/server/official/queries";
import { notFound } from "next/navigation";
import { currentUser } from "@/server/auth";
import { adminData, taxonomy } from "@/server/queries";
import { Heading } from "@/components/ui";
import { Action, ActionForm } from "@/components/actions";
import {
  roleNames,
  partnerKinds,
  partnerAmounts,
  type Role,
  type Profile,
  type PartnerKind,
  type PartnerAmount,
} from "@/lib/model";
export const metadata = { title: "운영 관리" };
export default async function Admin() {
  const u = await currentUser();
  if (!u?.admin) notFound();
  const marine = await dataStatus();
  const board = await boardAdmin(u);
  const partners = await partnerAdmin(u);
  const feedStatus = await officialSyncStatus();
  const d = await adminData(),
    tax = await taxonomy();
  return (
    <>
      <Heading
        title="운영 관리"
        description="회원 확인과 게시물 관리 내역은 처리자와 함께 기록됩니다."
      />
      <div className="notice">
        문의 버튼 사용은 거래 성사 수가 아닙니다. 시연 상품은 등록 성과 집계에서
        제외합니다.
      </div>
      <section className="admin-section">
        <h2>바다정보 · 위판 동향 자동 수집</h2>
        <p>
          작업 프로세스 최근 확인:{" "}
          {marine.heartbeat
            ? new Date(marine.heartbeat).toLocaleString("ko-KR", {
                timeZone: "Asia/Seoul",
              })
            : "아직 실행되지 않음"}
        </p>
        {marine.sources.map((s) => (
          <p key={s.id}>
            <a href={s.url}>{s.name}</a> ·{" "}
            {s.configured
              ? "키 설정됨 · 승인 여부는 수집 결과 확인"
              : "활용신청·승인 및 키 설정 대기"}{" "}
            · {s.env} · {s.schedule}
          </p>
        ))}
        <p className="muted">
          조석은 KHOA_STATIONS 관측소 매핑, 물량은 AUCTION_WEIGHT_UNIT=kg 확인이
          필요합니다. 키는 서버 환경 파일에만 설정하세요.
        </p>
        <details>
          <summary>
            작업별 결과 · 누락 기간 · 재시도 ({marine.jobs.length})
          </summary>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>자료 / 범위</th>
                  <th>상태</th>
                  <th>마지막 성공</th>
                  <th>다음 실행</th>
                  <th>관리</th>
                </tr>
              </thead>
              <tbody>
                {marine.jobs.map((j) => (
                  <tr key={j.id}>
                    <td>
                      {sourceNames(j.source)}
                      <small>
                        {j.scope} {j.basis_day}
                      </small>
                    </td>
                    <td>
                      {j.status} · {j.page} 페이지<small>{j.message}</small>
                    </td>
                    <td>
                      {j.last_success
                        ? new Date(j.last_success).toLocaleString("ko-KR", {
                            timeZone: "Asia/Seoul",
                          })
                        : "미수집"}
                    </td>
                    <td>
                      {new Date(j.next_run).toLocaleString("ko-KR", {
                        timeZone: "Asia/Seoul",
                      })}
                    </td>
                    <td>
                      <Action
                        key={String(j.next_run)}
                        endpoint="admin/data/retry"
                        payload={{ id: j.id }}
                      >
                        재시도 예약
                      </Action>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>
      <section className="admin-section">
        <h2>공식 시세 수집 상태</h2>
        <p className="muted">
          최근 3일 자료를 4시간 간격으로 재확인합니다. 수집 작업 실행이
          필요합니다.
        </p>
        {feedStatus.sources.map((s) => (
          <p key={s.provider}>
            {s.name} · {s.configured ? "인증 설정됨" : "인증 설정 필요"}
          </p>
        ))}
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>제공처 / 기준일</th>
                <th>결과</th>
                <th>수집 건수</th>
                <th>최근 확인</th>
              </tr>
            </thead>
            <tbody>
              {feedStatus.runs.map((r) => (
                <tr key={r.provider + r.basis_day}>
                  <td>
                    {r.provider} · {r.basis_day}
                  </td>
                  <td>
                    {
                      { success: "정상", empty: "자료 없음", error: "오류" }[
                        r.status as string
                      ]
                    }
                    <small>{r.message}</small>
                  </td>
                  <td>{r.item_count}</td>
                  <td>
                    {new Date(r.attempted_at).toLocaleString("ko-KR", {
                      timeZone: "Asia/Seoul",
                    })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="admin-section">
        <h2>최근 이용 현황</h2>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>날짜</th>
                <th>방문 회원</th>
                <th>실제 상품 등록</th>
                <th>연락 버튼 사용</th>
              </tr>
            </thead>
            <tbody>
              {d.activity.map((a) => (
                <tr key={String(a.day)}>
                  <td>{String(a.day).slice(0, 10)}</td>
                  <td>{a.visitors}</td>
                  <td>{a.listings}</td>
                  <td>{a.contacts}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="admin-section">
        <h2>회원 관리</h2>
        <div className="admin-members">
          {d.members.map((m) => {
            const p = m.profile as Profile;
            return (
              <article key={String(m.id)}>
                <div>
                  <h3>
                    {p.business} <small>{p.name}</small>
                  </h3>
                  {m.nickname && <p>게시판 별명: {String(m.nickname)}</p>}
                  <p>
                    {roleNames[m.role as Role]} · {p.region} ·{" "}
                    {m.phone
                      ? `${m.phone} (문자 인증)`
                      : `${p.contact} (직접 입력)`}
                  </p>
                  {m.role === "broker" && (
                    <p>
                      소속: {p.market} · 번호: {p.license}
                    </p>
                  )}
                  <span className="state">
                    {m.suspended ? "이용 정지" : "이용 중"}
                  </span>
                </div>
                <div className="row wrap">
                  {!m.admin && (
                    <Action
                      endpoint="admin/member"
                      payload={{ id: m.id, suspended: !m.suspended }}
                      confirmMessage="회원 이용 상태를 변경할까요?"
                    >
                      {m.suspended ? "정지 해제" : "이용 정지"}
                    </Action>
                  )}
                  <details>
                    <summary>역할 변경</summary>
                    {Object.entries(roleNames)
                      .filter(([r]) => r !== m.role && r !== "storage")
                      .map(([r, label]) => (
                        <Action
                          key={r}
                          endpoint="admin/member"
                          payload={{ id: m.id, role: r }}
                          confirmMessage={`${label}으로 역할을 변경할까요?`}
                        >
                          {label}
                        </Action>
                      ))}
                  </details>
                </div>
              </article>
            );
          })}
        </div>
      </section>
      <section className="admin-section">
        <h2>자유게시판 관리 · 최근 100개</h2>
        {board.map((p) => (
          <article className="board-admin-item" key={p.id}>
            <h3>{p.kind === "board_post" ? p.title : "댓글"}</h3>
            <p>게시판 별명: {p.nickname}</p>
            <p className="board-body">{p.body}</p>
            <small>대상 {p.id}</small>
            <Action
              key={String(p.hidden)}
              endpoint="board/moderate"
              payload={{ id: p.id, kind: p.kind, hidden: !p.hidden }}
              confirmMessage={
                p.hidden ? "다시 공개할까요?" : "이 게시물을 숨길까요?"
              }
            >
              {p.hidden ? "복구" : "숨김"}
            </Action>
          </article>
        ))}
      </section>
      <section className="admin-section">
        <h2>거래 피해 제보 관리 · 비공개 건과 최근 100개</h2>
        <p className="muted">
          당사자가 권리 침해를 주장하면 먼저 비공개(임시조치, 최대 30일)로
          돌리고 제보자에게 증빙을 요청합니다.
        </p>
        <p className="muted">
          <a href={ntsSource.url} target="_blank" rel="noreferrer">
            {ntsSource.name}
          </a>{" "}
          ·{" "}
          {ntsConfigured() ? "인증 설정됨" : "인증 설정 필요(NTS_SERVICE_KEY)"}
        </p>
        {!partners.length && <p className="muted">등록된 제보가 없습니다.</p>}
        {partners.map((p) => (
          <article className="board-admin-item partner-admin-item" key={p.id}>
            <h3>
              {p.business} · {partnerKinds[p.kind as PartnerKind]} ·{" "}
              {p.hidden ? "비공개" : "공개"}
            </h3>
            <p>
              사업자 {p.biz_no || "-"} · 전화 {p.phone || "-"} · {p.region} ·{" "}
              {partnerAmounts[p.amount_band as PartnerAmount]} · 발생{" "}
              {p.occurred_month}
            </p>
            <p className="board-body">{p.body}</p>
            <p>
              제보자: {p.reporter} · {p.reporter_contact}
            </p>
            {p.hidden && (
              <p>
                비공개 사유: {p.hidden_reason} · 비공개 처리일{" "}
                {new Date(p.updated_at).toLocaleDateString("ko-KR", {
                  timeZone: "Asia/Seoul",
                })}
              </p>
            )}
            <small>대상 {p.id}</small>
            {p.hidden ? (
              <Action
                key="show"
                endpoint="partner-reports/moderate"
                payload={{ id: p.id, hidden: false }}
                confirmMessage="이 제보를 다시 공개할까요?"
              >
                복구
              </Action>
            ) : (
              <ActionForm
                key="hide"
                endpoint="partner-reports/moderate"
                submitLabel="비공개 처리"
              >
                <input type="hidden" name="id" value={p.id} />
                <input type="hidden" name="hidden" value="true" />
                <label>
                  비공개 사유
                  <input name="reason" required minLength={2} maxLength={200} />
                </label>
              </ActionForm>
            )}
          </article>
        ))}
      </section>
      <section className="admin-section">
        <h2>신고 접수</h2>
        {!d.reports.length && <p className="muted">접수된 신고가 없습니다.</p>}
        {d.reports.map((r) => (
          <article className="admin-report" key={String(r.id)}>
            <h3>
              {r.kind} · {r.status === "open" ? "미처리" : "처리 완료"}
            </h3>
            <p>{r.reason}</p>
            {["board_post", "board_comment"].includes(r.kind) && (
              <details>
                <summary>신고 대상 내용 확인</summary>
                <p>
                  {r.board_author} ·{" "}
                  {r.board_deleted_at
                    ? "작성자 삭제"
                    : r.board_hidden
                      ? "숨김"
                      : "공개"}
                </p>
                {r.board_title && <h4>{r.board_title}</h4>}
                <p className="board-body">
                  {r.board_body ?? "대상 자료가 없습니다."}
                </p>
                {r.board_post_id && (
                  <Link href={`/board/${r.board_post_id}`}>게시글 주소</Link>
                )}
              </details>
            )}
            {["board_post", "board_comment"].includes(r.kind) && (
              <div className="row wrap">
                <Action
                  key={`hide-${r.board_hidden}`}
                  endpoint="board/moderate"
                  payload={{ id: r.target_id, kind: r.kind, hidden: true }}
                  confirmMessage="신고된 게시물을 숨길까요?"
                >
                  숨김
                </Action>
                <Action
                  key={`show-${r.board_hidden}`}
                  endpoint="board/moderate"
                  payload={{ id: r.target_id, kind: r.kind, hidden: false }}
                  confirmMessage="다시 공개할까요?"
                >
                  복구
                </Action>
              </div>
            )}
            {r.kind === "partner_report" && (
              <details>
                <summary>신고 대상 제보 확인</summary>
                <p>
                  {r.partner_business ?? "대상 자료가 없습니다."}
                  {r.partner_business != null && " · "}
                  {r.partner_business == null
                    ? ""
                    : r.partner_deleted_at
                      ? "제보자 삭제"
                      : r.partner_hidden
                        ? "비공개"
                        : "공개"}
                </p>
                <p className="board-body">{r.partner_body}</p>
                {r.partner_business != null && (
                  <p>
                    제보자: {r.partner_reporter} · {r.partner_reporter_contact}
                  </p>
                )}
              </details>
            )}
            {r.kind === "partner_report" &&
              r.partner_business != null &&
              !r.partner_deleted_at &&
              (r.partner_hidden ? (
                <Action
                  key="partner-show"
                  endpoint="partner-reports/moderate"
                  payload={{ id: r.target_id, hidden: false }}
                  confirmMessage="이 제보를 다시 공개할까요?"
                >
                  제보 복구
                </Action>
              ) : (
                <ActionForm
                  key="partner-hide"
                  endpoint="partner-reports/moderate"
                  submitLabel="제보 비공개 처리"
                >
                  <input type="hidden" name="id" value={r.target_id} />
                  <input type="hidden" name="hidden" value="true" />
                  <label>
                    비공개 사유
                    <input
                      name="reason"
                      required
                      minLength={2}
                      maxLength={200}
                    />
                  </label>
                </ActionForm>
              ))}
            <small>
              {r.reporter} · 대상 {r.target_id}
            </small>
            {r.status === "open" ? (
              <ActionForm endpoint="admin/report" submitLabel="처리 완료 기록">
                <input type="hidden" name="id" value={String(r.id)} />
                <label>
                  조치 내용
                  <input name="resolution" required />
                </label>
              </ActionForm>
            ) : (
              <p>
                {r.resolution} · 처리자 {r.handled_by}
              </p>
            )}
          </article>
        ))}
      </section>
      <section className="admin-section">
        <h2>게시물 노출 관리</h2>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>종류</th>
                <th>제목</th>
                <th>상태</th>
                <th>관리</th>
              </tr>
            </thead>
            <tbody>
              {d.content.map((c) => (
                <tr key={String(c.id)}>
                  <td>{c.kind}</td>
                  <td>
                    {c.title}
                    <small>{String(c.id)}</small>
                  </td>
                  <td>{c.hidden ? "숨김" : "노출"}</td>
                  <td>
                    <Action
                      endpoint="admin/content"
                      payload={{ id: c.id, kind: c.kind, hidden: !c.hidden }}
                      confirmMessage="게시물 노출 상태를 변경할까요?"
                    >
                      {c.hidden ? "다시 노출" : "숨기기"}
                    </Action>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="admin-section">
        <h2>지역·어종 관리</h2>
        <ActionForm endpoint="admin/taxonomy" submitLabel="추가">
          <div className="field-pair">
            <label>
              종류
              <select name="kind">
                <option value="region">지역</option>
                <option value="species">어종</option>
              </select>
            </label>
            <label>
              이름
              <input name="name" required maxLength={60} />
            </label>
          </div>
        </ActionForm>
        <details>
          <summary>현재 목록</summary>
          <p>{tax.regions.join(" · ")}</p>
          <p className="muted">
            어종은 회원도 직접 추가할 수 있습니다. 잘못된 항목은 숨기면 더 이상
            고를 수 없습니다.
          </p>
          <div className="row wrap">
            {tax.species.map((s) => (
              <Action
                key={s}
                endpoint="admin/taxonomy"
                payload={{ kind: "species", name: s, active: false }}
                confirmMessage={`'${s}' 어종을 목록에서 숨길까요?`}
              >
                {s} 숨김
              </Action>
            ))}
          </div>
          {d.hiddenSpecies.length > 0 && (
            <>
              <p className="muted">숨긴 어종</p>
              <div className="row wrap">
                {d.hiddenSpecies.map((s) => (
                  <Action
                    key={s}
                    endpoint="admin/taxonomy"
                    payload={{ kind: "species", name: s, active: true }}
                  >
                    {s} 다시 표시
                  </Action>
                ))}
              </div>
            </>
          )}
        </details>
      </section>
      <section className="admin-section">
        <h2>검증된 공식 경락 정보 등록</h2>
        <p className="muted">
          원문 기준일·규격·제공 범위와 재사용 가능 여부를 확인한 자료만
          등록하세요. 회원 판매가와 별도로 표시됩니다.
        </p>
        <ActionForm
          endpoint="admin/official"
          mode="official"
          submitLabel="공식 참고 정보 등록"
        >
          <div className="field-pair">
            <label>
              출처 기관
              <input name="sourceName" required />
            </label>
            <label>
              원문 HTTPS 주소
              <input name="sourceUrl" type="url" required />
            </label>
          </div>
          <div className="field-pair">
            <label>
              기준일
              <input name="day" type="date" required />
            </label>
            <label>
              지역
              <input name="region" required />
            </label>
          </div>
          <div className="field-pair">
            <label>
              어종
              <input name="species" required />
            </label>
            <label>
              상태
              <input name="state" required placeholder="선어·활어·냉동" />
            </label>
          </div>
          <div className="field-pair">
            <label>
              규격
              <input name="grade" required />
            </label>
            <label>
              거래 단위
              <input name="unit" required />
            </label>
          </div>
          <div className="field-pair">
            <label>
              최소 가격
              <input name="priceMin" type="number" min="1" required />
            </label>
            <label>
              최대 가격
              <input name="priceMax" type="number" min="1" required />
            </label>
          </div>
          <label className="check">
            <input name="verified" type="checkbox" required />
            원문·기준일·제공 범위·이용 조건을 확인했습니다.
          </label>
        </ActionForm>
      </section>
      <section className="admin-section">
        <h2>운영 변경 이력</h2>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>처리 시각</th>
                <th>운영자</th>
                <th>작업</th>
                <th>대상</th>
              </tr>
            </thead>
            <tbody>
              {d.audit.map((a) => (
                <tr key={String(a.id)}>
                  <td>
                    {new Date(a.created_at).toLocaleString("ko-KR", {
                      timeZone: "Asia/Seoul",
                    })}
                  </td>
                  <td>{a.actor}</td>
                  <td>{a.action}</td>
                  <td>{a.target}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
