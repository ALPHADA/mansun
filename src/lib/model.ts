import { z } from "zod";
export const roles = ["broker", "buyer"] as const;
// Retain historical member roles without offering new storage registrations.
export type Role = (typeof roles)[number] | "storage";
export const roleNames: Record<Role, string> = {
  broker: "중매인",
  buyer: "매입회원",
  storage: "기존 회원",
};
export const provinces = [
  "인천",
  "경기",
  "강원",
  "충남",
  "충북",
  "대전",
  "세종",
  "전북",
  "전남",
  "광주",
  "경북",
  "경남",
  "대구",
  "울산",
  "부산",
  "제주",
  "서울",
];
export const defaultSpecies = [
  "꽃게",
  "대게",
  "홍게",
  "킹크랩",
  "오징어",
  "갑오징어",
  "한치",
  "주꾸미",
  "낙지",
  "문어",
  "고등어",
  "갈치",
  "조기",
  "굴비",
  "민어",
  "병어",
  "삼치",
  "방어",
  "부시리",
  "참치",
  "광어",
  "우럭",
  "도다리",
  "가자미",
  "참돔",
  "감성돔",
  "돌돔",
  "농어",
  "숭어",
  "전어",
  "멸치",
  "꽁치",
  "청어",
  "대구",
  "명태",
  "아귀",
  "장어",
  "붕장어",
  "연어",
  "송어",
  "복어",
  "쥐치",
  "임연수",
  "볼락",
  "노래미",
  "새우",
  "대하",
  "흰다리새우",
  "랍스터",
  "전복",
  "소라",
  "굴",
  "바지락",
  "꼬막",
  "가리비",
  "홍합",
  "키조개",
  "해삼",
  "멍게",
  "개불",
  "성게",
  "미역",
  "김",
  "다시마",
];
const line = (max = 100) =>
  z
    .string()
    .trim()
    .min(1, "필수 항목을 입력해주세요.")
    .max(max)
    .refine((v) => !/[\r\n]/.test(v), "한 줄로 입력해주세요.");
// 문자 인증 없이 직접 입력한 연락처에만 적용한다. 같은 숫자 반복·연속 숫자는 가짜 번호로 본다.
export function plausiblePhone(phone: string) {
  const subscriber = phone.slice(3);
  return (
    !/^(\d)\1+$/.test(subscriber) &&
    !"0123456789".includes(subscriber) &&
    !"9876543210".includes(subscriber)
  );
}
// 회원이 직접 추가하는 어종 이름. 쉼표·기호를 막아 여러 어종을 한 이름으로 넣지 못하게 한다.
export const speciesName = z
  .string()
  .transform((s) => s.trim().replace(/\s+/g, " "))
  .pipe(
    z
      .string()
      .min(1, "어종 이름을 입력해주세요.")
      .max(30)
      .regex(
        /^[가-힣A-Za-z0-9 ]+$/,
        "어종 이름은 한글·영문·숫자만 쓸 수 있습니다. 여러 어종은 하나씩 추가해주세요.",
      )
      // 목록은 비로그인 화면에도 나오므로 전화번호 같은 긴 숫자는 받지 않는다.
      .refine((v) => !/\d{4,}/.test(v), "어종 이름을 확인해주세요."),
  );
export const phoneSchema = z
  .string()
  .transform((s) => s.replace(/[-\s]/g, ""))
  // 010은 가운데 자리가 2~9로 시작하는 11자리만 발급된다.
  .pipe(
    z
      .string()
      .regex(
        /^(010[2-9]\d{7}|01[16789]\d{7,8})$/,
        "휴대폰 번호를 확인해주세요.",
      ),
  );
const price = z.coerce
  .number()
  .int()
  .min(1, "금액은 1원 이상이어야 합니다.")
  .max(1000000000);
const quantity = z.coerce.number().positive().max(100000000);
export const profileSchema = z.object({
  name: line(40),
  business: line(80),
  industry: line(40),
  region: line(60),
  market: z.string().trim().max(80).default(""),
  license: z.string().trim().max(40).default(""),
  bio: z.string().trim().max(1500).default(""),
  hours: line(80).default("06:00–18:00"),
  specialties: z.array(line(30)).max(30).default([]),
  procurement: z.boolean().default(false),
  contact: phoneSchema,
  interests: z
    .object({
      regions: z.array(line(60)).max(20),
      species: z.array(line(30)).max(30),
    })
    .default({ regions: [], species: [] }),
  digestHour: z.coerce.number().int().min(0).max(23).default(7),
  notifications: z.boolean().default(true),
});
export type Profile = z.infer<typeof profileSchema>;
export const signupSchema = z
  .object({
    role: z.enum(roles),
    profile: profileSchema,
    consent: z.literal(true),
  })
  .refine(
    (d) => d.role !== "broker" || !!(d.profile.market && d.profile.license),
    { message: "소속 위판장과 중매인 번호를 입력해주세요.", path: ["profile"] },
  );
export const listingSchema = z
  .object({
    species: line(30),
    state: z.enum(["선어", "활어", "냉동"]),
    grade: line(80),
    region: line(60),
    market: line(80),
    unit: z.enum(["kg", "상자", "마리"]),
    priceMin: price,
    priceMax: price,
    quantity,
    weightKg: z.number().positive().max(100000).nullable().default(null),
    minimum: quantity,
    pickup: line(160),
    pickupHours: line(100),
    note: z.string().trim().max(1500).default(""),
    photos: z
      .array(z.string().regex(/^\/media\/[0-9a-f-]+\.webp$/))
      .min(1, "사진을 한 장 이상 등록해주세요.")
      .max(5),
    confirmed: z.literal(true),
  })
  .refine((d) => d.priceMax >= d.priceMin, {
    message: "최대 금액은 최소 금액 이상이어야 합니다.",
    path: ["priceMax"],
  })
  .refine((d) => d.minimum <= d.quantity, {
    message: "최소 구매량은 판매 수량 이하여야 합니다.",
    path: ["minimum"],
  });
export type ListingData = z.infer<typeof listingSchema>;
export const requestSchema = z.object({
  species: line(30),
  grade: line(80),
  region: line(60),
  quantity,
  unit: z.enum(["kg", "상자", "마리"]),
  budget: price,
  receiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  note: z.string().trim().max(1500).default(""),
});
export type RequestData = z.infer<typeof requestSchema>;
export interface User {
  id: string;
  phone: string | null;
  role: Role;
  profile: Profile;
  approval: "pending" | "approved" | "rejected";
  admin: boolean;
  suspended: boolean;
  created_at: string;
  demo: boolean;
}
export interface Listing {
  id: string;
  owner_id: string;
  data: ListingData;
  created_at: string;
  updated_at: string;
  expires_at: string;
  closed_at: string | null;
  hidden: boolean;
  demo: boolean;
  seller?: { name: string; business: string; hours: string; contact?: string };
}
export type PublicListing = Omit<Listing, "data"> & {
  data: Omit<ListingData, "priceMin" | "priceMax" | "pickup"> & {
    priceMin?: number;
    priceMax?: number;
    pickup?: string;
  };
};
export interface BuyRequest {
  id: string;
  owner_id: string;
  data: RequestData;
  created_at: string;
  closed_at: string | null;
  hidden: boolean;
  demo: boolean;
  business?: string;
  contact?: string;
}
export interface Notification {
  id: string;
  title: string;
  body: string;
  href: string;
  read_at: string | null;
  created_at: string;
}
export interface MarketGroup {
  region: string;
  species: string;
  state: string;
  grade: string;
  unit: string;
  weightKg: number | null;
  priceMin: number;
  priceMax: number;
  quantity: number;
  count: number;
  brokers: number;
  demo: boolean;
}
export function kstDay(date: Date = new Date()) {
  return new Date(date.getTime() + 9 * 3600000).toISOString().slice(0, 10);
}
export function endOfDay(day = kstDay()) {
  return new Date(`${day}T23:59:59.999+09:00`).toISOString();
}
export function isOpen(
  item: Pick<Listing, "closed_at" | "expires_at" | "hidden">,
  now = new Date(),
) {
  return !item.closed_at && !item.hidden && new Date(item.expires_at) > now;
}
export function kgPrice(d: ListingData) {
  const divisor = d.unit === "kg" ? 1 : d.weightKg;
  return divisor ? Math.round(d.priceMin / divisor) : null;
}
export function publicListing(item: Listing, member: boolean): PublicListing {
  const { priceMin, priceMax, pickup, ...rest } = item.data;
  return {
    ...item,
    data: member ? { ...rest, priceMin, priceMax, pickup } : rest,
    seller: item.seller
      ? {
          ...item.seller,
          ...(!member || item.demo ? { contact: undefined } : {}),
        }
      : undefined,
  };
}
export function groupMarket(listings: Listing[]): MarketGroup[] {
  const groups = new Map<string, MarketGroup & { owners: Set<string> }>();
  for (const l of listings.filter((x) => !x.hidden)) {
    const d = l.data,
      key = JSON.stringify([
        d.region,
        d.species,
        d.state,
        d.grade,
        d.unit,
        d.weightKg,
        l.demo,
      ]);
    const g = groups.get(key) || {
      region: d.region,
      species: d.species,
      state: d.state,
      grade: d.grade,
      unit: d.unit,
      weightKg: d.weightKg,
      priceMin: d.priceMin,
      priceMax: d.priceMax,
      quantity: 0,
      count: 0,
      brokers: 0,
      demo: l.demo,
      owners: new Set<string>(),
    };
    g.priceMin = Math.min(g.priceMin, d.priceMin);
    g.priceMax = Math.max(g.priceMax, d.priceMax);
    g.quantity += d.quantity;
    g.count++;
    g.owners.add(l.owner_id);
    groups.set(key, g);
  }
  return [...groups.values()].map(({ owners, ...g }) => ({
    ...g,
    quantity: Math.round(g.quantity * 1000) / 1000,
    brokers: owners.size,
  }));
}
export const money = (n: number) => new Intl.NumberFormat("ko-KR").format(n);
export const dateLabel = (s: string) =>
  new Intl.DateTimeFormat("ko-KR", {
    month: "long",
    day: "numeric",
    timeZone: "Asia/Seoul",
  }).format(new Date(s));
export function matchesInterests(
  region: string,
  species: string,
  interests: Profile["interests"],
) {
  return (
    (!interests.regions.length ||
      interests.regions.some((r) => region.includes(r))) &&
    (!interests.species.length || interests.species.includes(species))
  );
}
// 거래 피해 제보. 상호·사업자등록번호·전화로만 대상을 특정하고 대표자 실명·계좌는 받지 않는다.
export const partnerKinds = {
  unpaid: "미수금",
  late: "대금 지연",
  noshow: "주문 후 취소·노쇼",
  quality: "품질·중량 문제",
  other: "기타",
} as const;
export const partnerAmounts = {
  none: "해당 없음",
  under1m: "100만원 미만",
  "1m5m": "100만~500만원",
  "5m10m": "500만~1천만원",
  over10m: "1천만원 이상",
} as const;
export type PartnerKind = keyof typeof partnerKinds;
export type PartnerAmount = keyof typeof partnerAmounts;
const keys = <T extends object>(o: T) =>
  Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
// 국세청 사업자등록번호 검증식. 마지막 자리가 검증 숫자다.
export function validBizNo(value: string) {
  if (!/^\d{10}$/.test(value)) return false;
  const d = [...value].map(Number);
  const sum =
    [1, 3, 7, 1, 3, 7, 1, 3, 5].reduce((a, w, i) => a + d[i] * w, 0) +
    Math.floor((d[8] * 5) / 10);
  return (10 - (sum % 10)) % 10 === d[9];
}
export const bizNoSchema = z
  .string()
  .transform((s) => s.replace(/[-\s]/g, ""))
  .pipe(z.string().refine(validBizNo, "사업자등록번호 10자리를 확인해주세요."));
// 거래처 번호는 가게 유선 전화도 많아 휴대폰 전용인 phoneSchema와 따로 둔다.
export const partnerPhoneSchema = z
  .string()
  .transform((s) => s.replace(/[-\s]/g, ""))
  .pipe(
    z
      .string()
      .regex(
        /^(010[2-9]\d{7}|01[16789]\d{7,8}|02\d{7,8}|0[3-6][1-5]\d{7,8}|070\d{8})$/,
        "전화번호를 확인해주세요.",
      ),
  );
// 상호에서 법인 표기((주)·㈜·주식회사 등)와 기호·공백을 뺀 알맹이. 가림 표시와 검색 열쇠가 같은 기준을 쓴다.
function businessCore(name: string) {
  return name
    .normalize("NFKC")
    .replace(/\(\s*[주유사재합자]\s*\)|주식회사|유한회사/g, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
}
// 비로그인 목록에는 첫 글자만 남긴다. 글자 수가 드러나지 않게 가림 길이는 고정한다.
export function maskBusiness(name: string) {
  return ([...businessCore(name)][0] || "") + "○○";
}
export function maskPhone(phone: string) {
  const area = phone.startsWith("02") ? 2 : 3;
  return `${phone.slice(0, area)}-****-${phone.slice(-4)}`;
}
// 조회어가 사업자등록번호일 때만 그 10자리를 돌려준다. 02-1234-5677처럼 검증식을 우연히 통과하는
// 전화번호(10자리 전화번호의 약 10%)는 사업자등록번호로 보지 않아 국세청으로 보내지 않는다.
export function bizNoQuery(query: string) {
  const digits = query.trim().replace(/[-\s]/g, "");
  // 국내 전화번호는 모두 0으로 시작하고 사업자등록번호 앞자리(세무서 코드)는 0으로 시작하지 않는다.
  return validBizNo(digits) &&
    !digits.startsWith("0") &&
    !partnerPhoneSchema.safeParse(digits).success
    ? digits
    : null;
}
export function formatBizNo(value: string) {
  return `${value.slice(0, 3)}-${value.slice(3, 5)}-${value.slice(5)}`;
}
// 상호 검색 열쇠: 표기 차이(띄어쓰기, (주)·주식회사, 대소문자)를 없애고 완전 일치로만 찾는다.
export function businessKey(name: string) {
  return businessCore(name).toLowerCase();
}
// 본문에 숫자로 적은 전화·계좌번호를 잡는다.
// 1) 글자(한글·영문)가 끼지 않고 기호·공백으로만 이어진 숫자를 한 묶음으로 본다. "ㅡ"·"ㅣ"는 줄표 대신 쓰여 기호로 친다(NFKC 뒤에는 U+1173·U+1175가 된다).
// 2) 묶음을 공백으로 나눈 토막 중 온전한 날짜·기간·쉼표 금액은 세지 않는다. 다만 다른 숫자 토막 뒤에 오면 센다
//    ("010 2025-10-12"처럼 번호 뒷부분을 날짜 모양으로 쓴 경우).
// 3) 센 숫자가 9자리 이상이면 번호로 본다.
// 글자로 풀어 쓴 번호, 날짜 뒤에 붙인 짧은 숫자까지 막지는 못하므로 신고·비공개 절차가 뒤를 받친다.
const DAY = "(?:0?[1-9]|1[0-2])[-./](?:0?[1-9]|[12]\\d|3[01])";
const DATE = `(?:(?:19|20)\\d{2}[-./]${DAY}|\\d{2}\\.(?:0?[1-9]|1[0-2])\\.(?:0?[1-9]|[12]\\d|3[01]))`;
const EXEMPT = new RegExp(
  `^(?:${DATE}(?:[-~]${DATE})?|(?:0?[1-9]|1[0-2])/(?:0?[1-9]|[12]\\d|3[01])|\\d{1,3}(?:,\\d{3})+)$`,
);
export function looksLikeNumber(text: string) {
  const runs =
    text
      .normalize("NFKC")
      // "2025. 10. 12."처럼 띄어 쓴 날짜는 한 토막으로 붙여 날짜 면제를 받게 한다.
      .replace(/((?:19|20)\d{2})\.\s*(\d{1,2})\.\s*(\d{1,2})\.?/g, "$1.$2.$3")
      .match(/\d(?:(?:[^\p{L}\d]|[ㅡㅣ\u1173\u1175])*\d)*/gu) || [];
  return runs.some((run) => {
    let digits = 0;
    for (const raw of run.split(/\s+/)) {
      const token = raw.replace(/^\D+|\D+$/g, "");
      if (!token || (!digits && EXEMPT.test(token))) continue;
      digits += token.replace(/\D/g, "").length;
    }
    return digits >= 9;
  });
}
const blank = (v: unknown) =>
  typeof v === "string" && !v.trim() ? undefined : v;
export const partnerReportSchema = z
  .object({
    business: line(40).refine(
      (v) => businessKey(v).length >= 2,
      "상호를 2자 이상 입력해주세요.",
    ),
    bizNo: z.preprocess(blank, bizNoSchema.optional()),
    phone: z.preprocess(blank, partnerPhoneSchema.optional()),
    region: z.enum(provinces as [string, ...string[]], {
      error: "지역을 선택해주세요.",
    }),
    kind: z.enum(keys(partnerKinds), { error: "피해 유형을 선택해주세요." }),
    amountBand: z.enum(keys(partnerAmounts), {
      error: "금액대를 선택해주세요.",
    }),
    occurredMonth: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "발생 시기를 연-월로 입력해주세요.")
      .refine(
        (v) => v >= "2000-01" && v <= kstDay().slice(0, 7),
        "발생 시기를 확인해주세요.",
      ),
    body: z
      .string()
      .trim()
      .min(20, "피해 내용을 20자 이상 사실대로 적어주세요.")
      .max(1000, "피해 내용은 1000자 이하로 적어주세요.")
      // 본문은 회원 모두가 보므로 전화·계좌번호처럼 긴 숫자는 받지 않는다.
      .refine(
        (v) => !looksLikeNumber(v),
        "내용에는 전화번호·계좌번호를 적지 마세요. 날짜는 2025-10-12, 금액은 1,500,000원처럼 적어주세요.",
      ),
    agree: z.union([z.literal(true), z.literal("on")], {
      error: "사실 확인과 책임 안내에 동의해주세요.",
    }),
  })
  .refine((v) => v.bizNo || v.phone, {
    message: "사업자등록번호나 전화번호 중 하나는 입력해주세요.",
    path: ["bizNo"],
  })
  // 상호는 회원에게 원문으로 보이므로 전화번호·사업자번호를 상호 칸에 적어 가림을 피하지 못하게 한다.
  // "365 247 365" 같은 숫자 상호는 번호 형식이 아니라 통과한다.
  .refine(
    (v) => {
      const d = v.business.normalize("NFKC").replace(/\D/g, "");
      return !(
        partnerPhoneSchema.safeParse(d).success ||
        validBizNo(d) ||
        (v.phone && d.includes(v.phone)) ||
        (v.bizNo && d.includes(v.bizNo))
      );
    },
    {
      message: "상호에는 전화번호나 사업자등록번호를 적지 마세요.",
      path: ["business"],
    },
  );
export type PartnerReportInput = z.infer<typeof partnerReportSchema>;
