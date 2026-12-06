# API v1

기본 경로 `/api/v1`. JSON 응답, 세션 쿠키 `mansun_session` 사용. 변경 요청은 `Content-Type: application/json`과 배포 주소에 일치하는 `Origin`이 필요합니다. 응답은 `private, no-store`입니다. 오류 형식은 `{ "error": "사용자 안내" }`이며 상태 코드 400/401/403/404/413/429/503을 구분합니다.

## 조회

| 경로               | 내용                                                                            |
| ------------------ | ------------------------------------------------------------------------------- |
| GET /me            | 내 회원 정보 또는 null                                                          |
| GET /taxonomy      | 활성 지역·어종                                                                  |
| GET /listings      | 지역·어종·상태·검색어·페이지별 상품 (`region`, `species`, `state`, `q`, `page`) |
| GET /listings/:id  | 상품 상세. 비로그인 가격·연락처·인수 위치 제거                                  |
| GET /brokers/:id   | 중매인 소개. 비로그인 연락처 제거                                        |
| GET /requests      | 로그인 회원용 매입 요청                                                         |
| GET /market        | 공식 위판·KAMIS 시세는 공개, 중매인 등록 시세는 로그인 회원용 (`day=YYYY-MM-DD`, `region`)                       |
| GET /notifications | 내 알림 100개                                                                   |
| GET /api/health    | 웹·DB 연결 상태 (v1 밖)                                                         |

## 인증

- `POST /auth/request`: `{phone}` → `{challengeId}`. 번호별 60초 간격·일 10회, 서비스 전체 일 500회 제한. 5분 만료, 코드 해시 저장.
- `POST /auth/verify`: `{challengeId, code, signup?}`. 기존 회원은 세션 발급, 신규 회원은 `{needsSignup:true}` 후 동일 challenge에 가입 정보를 추가. 실패 5회 제한, 성공한 challenge 재사용 불가.
- `signup`: `{role, consent:true, profile}`. 역할은 `broker|buyer`, 필드는 `src/lib/model.ts`의 스키마가 기준입니다.
- `POST /auth/logout`: 세션 폐기·쿠키 제거.

로컬 개발 미리보기의 `developmentCode`는 운영 환경이나 공개 도메인에서는 반환하지 않습니다. 시연 로그인 전용 공개 엔드포인트는 없습니다.

## 회원 기능

- `POST /profile`: 프로필·관심 조건·알림 설정. 직접 입력한 연락처를 바꿀 때 다른 회원이 쓰는 번호면 409.
- `POST /upload`: multipart `file`, 중매인만. 최대 10MB, 최대 일 100장. 이미지 디코딩 후 최대 1600px WebP로 재인코딩하고 메타데이터 제거.
- `POST /listings`: 상품 스키마. `id`가 있으면 본인 활성 상품 수정. 본인 업로드 사진과 `confirmed:true` 필수.
- `POST /listings/close`: `{id}`.
- `POST /requests`: 매입 요청 스키마. 매입회원만 가능.
- `POST /requests/close`: `{id}`.
- `POST /taxonomy/species`: `{name}`. 로그인 회원이 목록에 없는 어종을 추가하고 `{name}`(공백 정리된 이름)을 받습니다. 한글·영문·숫자만, 회원당 하루 20개, 운영자가 숨긴 이름은 409. 상품·매입 요청·프로필(주요 취급 어종, 관심 어종)의 어종은 모두 활성 어종 목록에 있어야 하며 아니면 400.
- `POST /favorites`: `{id}` → `{saved:boolean}`.
- `POST /notifications/read`: `{id?}`. 미지정 시 내 알림 모두 읽음.
- `POST /reports`: `{kind,id,reason}`. `kind=listing|request|broker|board_post|board_comment|partner_report`, 사유 5자 이상, 일 10회 제한.
- `POST /activity`: `{kind:"visit"|"contact",target?}`. 방문은 회원별 일 1건.

## 운영자

`POST /admin/member`, `/admin/content`, `/admin/report`, `/admin/taxonomy`, `/admin/official`은 모두 서버에서 운영자 권한을 검사하고 성공한 작업을 트랜잭션 안에서 감사 기록으로 저장합니다. 클라이언트가 제출한 역할·관리자 표시는 권한 근거로 사용하지 않습니다.

네이티브 앱은 이 서비스 계층을 재사용할 수 있지만, 앱용 인증 전달·Origin 정책과 푸시 알림은 별도 도입 대상입니다.

## 카카오 로그인
- `GET /api/auth/kakao?next=/market`: 카카오 인가 화면으로 이동. 10분짜리 일회용 state를 서버와 HttpOnly 쿠키로 대조합니다.
- `GET /api/auth/kakao/callback`: 인가 코드 교환 및 카카오 회원번호 확인. 기존 회원은 로그인, 새 회원은 `/signup/kakao`로 이동합니다.
- `POST /api/v1/auth/kakao/signup`: 카카오 인증 후 30분 이내 역할·프로필·약관 동의 입력. 기존 signupSchema를 사용합니다. Origin 검증과 일회용 가입 쿠키가 필요합니다.
- 카카오 ID는 서버에서만 확인합니다. 브라우저에서 보내는 ID, 이메일 또는 업무 연락처로 기존 계정을 연결하지 않습니다. 카카오 회원이 직접 입력한 업무 연락처는 SMS 로그인 번호와 별개입니다.
- 카카오 토큰은 사용자 확인 요청에만 사용하고 DB/브라우저/로그에 저장하지 않습니다.

## 자유게시판

읽기는 공개, 쓰기는 로그인한 정상 회원만 가능하다. 공개 응답의 작성자 정보는 별명만 포함하며 업무 프로필·연락처·작성자 회원 ID를 포함하지 않는다.

- `GET /board/posts?q=&page=1`: 제목·본문 검색, 최신순 20개 `{items,hasMore}`.
- `GET /board/posts/:id`: 글 상세와 현재 사용자 소유 여부 `own`. 숨김·삭제·정지 회원 글은 404.
- `GET /board/posts/:id/comments?page=1`: 최신순 댓글 50개 `{items,hasMore}`. 글 접근 불가 시 404.
- `POST /board/settings`: `{nickname,notifications:"true"|"false"}`. 별명 NFKC 정규화·앞뒤 공백 제거, 2~20자 한글·영문·숫자·공백·밑줄. 영문 대소문자 무시 중복 금지.
- `POST /board/posts`: `{title,body,id?}`. 제목 1~100자, 본문 1~10000자. ID가 있으면 본인 글 수정.
- `POST /board/posts/delete`: `{id}`. 본인 글 비공개 삭제. 댓글도 읽기·쓰기가 차단된다.
- `POST /board/comments`: `{postId,body}` 생성 또는 `{id,body}` 본인 댓글 수정. 본문 1~2000자.
- `POST /board/comments/delete`: `{id}`. 본인 댓글 비공개 삭제.
- `POST /board/moderate`: 운영자 전용 `{id,kind:"board_post"|"board_comment",hidden:boolean}`. 숨김·복구 및 운영 이력 기록. 삭제한 콘텐츠는 복구하지 않는다.
- 기존 `POST /reports`에 `board_post`, `board_comment` 종류를 추가한다. 공개 중인 대상만 신고 가능하다.

신규 작성은 글·댓글 각각 10초 간격, 최근 24시간 글 20개·댓글 100개까지다. 삭제해도 한도 집계에 포함된다. 자기 글 댓글과 알림을 끈 작성자에게는 댓글 알림을 만들지 않는다. 알림은 게시글 링크와 고정 안내 문구만 저장한다.

## 거래 피해 제보

읽기 전용 API는 두지 않는다. 목록·조회·상세는 서버 화면(`/partners`, `/partners/:id`)에서만 제공해 원문이 비로그인 응답에 실리지 않게 한다. 공개 목록은 가린 상호(첫 글자+○○), 지역(시·도), 피해 유형, 금액대, 발생 월, 등록일만 포함한다. 제보자 정보는 어떤 회원 화면에도 포함하지 않는다.

- `POST /partner-reports`: `{business,bizNo?,phone?,region,kind,amountBand,occurredMonth,body,agree}`. 사업자등록번호(검증식 확인)나 전화번호(휴대폰·유선) 중 하나 필수. `kind=unpaid|late|noshow|quality|other`, `amountBand=none|under1m|1m5m|5m10m|over10m`, `occurredMonth=YYYY-MM`(미래 불가), 본문 20~1000자(9자리 이상 숫자 불가), `agree` 필수. 60초 간격·최근 24시간 3건(삭제분 포함), 같은 회원의 같은 번호 중복 제보는 409. 수정은 없다.
- `POST /partner-reports/delete`: `{id}`. 본인 제보 비공개 삭제. 삭제했거나 운영자가 비공개로 둔 제보는 1년 뒤 작업 프로세스가 완전히 지운다.
- `POST /partner-reports/moderate`: 운영자 전용 `{id,hidden,reason?}`. 비공개 시 사유 2~200자 필수. 감사 기록(`partner.moderate`)과 제보자 알림(고정 문구)을 남긴다.
- 당사자 소명·삭제 요청과 일반 신고는 `POST /reports`의 `kind=partner_report`로 접수한다. 공개 중인 제보만 대상이 된다.
- 조회(`/partners?q=`)는 로그인 회원만, 사업자등록번호·전화번호·상호(공백·(주)·대소문자 무시)가 **완전히 일치**할 때만 결과를 준다. 숫자로만 된 상호도 상호로 비교한다. 회원당 최근 24시간 100회이며 `activity(kind='partner_search')`에 횟수만 기록하고 30일 뒤 지운다.
- 상세(`/partners/:id`)는 남의 제보를 회원당 최근 24시간 100건까지 열람할 수 있다(같은 제보 재열람·본인 제보·운영자는 제외). `activity(kind='partner_view',target=제보 ID)`로 세고 30일 뒤 지운다. 목록을 넘기며 원문을 모으는 것을 막기 위한 한도다.
- 국세청 사업자등록 상태: 조회어가 유효한 사업자등록번호이고 조회가 한도 안에서 성공했을 때, 그리고 사업자등록번호가 있는 제보 상세에서 [국세청 상태조회 API](https://www.data.go.kr/data/15081808/openapi.do)로 계속·휴업·폐업(폐업일)·미등록 여부를 받아 함께 보여준다. 번호만 전송한다. `NTS_SERVICE_KEY`가 없거나 4초 안에 믿을 수 있는 응답이 없으면 표시하지 않고 조회 자체는 그대로 동작한다. 성공한 응답만 번호별로 6시간(최대 2000개) 메모리에 둔다. 연결·인증 실패 뒤에는 1분 동안 호출을 쉬고 로그에 종류(`http 401`, `timeout` 등)만 남긴다. 0으로 시작하거나 전화번호 형식인 조회어(예: 검증식을 우연히 통과하는 02-1234-5677)는 사업자등록번호로 보지 않아 전송하지 않는다. 제보가 0건이어도 표시한다.
