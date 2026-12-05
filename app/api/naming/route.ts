import OpenAI from "openai";
import { createClient } from "@supabase/supabase-js";
import { getFreeLimiter } from "@/lib/upstash";
import { rateLimit } from "@/lib/rate-limiter";
import { calcSaju, sajuToPromptText } from "@/lib/saju";
import { hasHangul, romanizeHangulName } from "@/lib/romanize";

// OpenAI 클라이언트 — 요청 시점에 초기화 (env var 누락 시 모듈 크래시 방지)
let _openai: OpenAI | null = null;
function getOpenAI(): OpenAI {
  if (!_openai) {
    const key = process.env.OPENAI_API_KEY;
    if (!key) throw new Error("OPENAI_API_KEY is not set");
    _openai = new OpenAI({ apiKey: key });
  }
  return _openai;
}

const CATEGORY_LABEL: Record<string, string> = {
  child: "태어날 아이·자녀 이름",
  self: "나 자신의 이름·개명",
  brand: "브랜드·상호·서비스명",
  pet: "반려동물 이름",
  stage: "활동명·예명·닉네임",
  korean_to_foreign: "한국이름 → 외국이름 변환",
  foreign_to_korean: "외국이름 → 한국이름 변환",
};

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("Supabase admin env missing");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function getIp(req: Request): string {
  const fwd = (req as unknown as { headers: { get: (k: string) => string | null } })
    .headers.get("x-forwarded-for");
  return fwd?.split(",")[0]?.trim() ?? "unknown";
}

async function isUserPaid(userId: string): Promise<boolean> {
  try {
    const { data } = await getAdminClient()
      .from("user_plans")
      .select("plan, plan_expires_at")
      .eq("user_id", userId)
      .single();
    if (!data || data.plan === "free") return false;
    if (data.plan_expires_at && new Date(data.plan_expires_at) < new Date()) return false;
    return true;
  } catch {
    return false;
  }
}

// ─── 이름 중복 방지 ───────────────────────────────────────────
// 같은 이름이 반복되는 원인: (1) 선택지 문구에 든 예시 이름(하늘, 새벽)이 결과로 새어 나옴,
// (2) 프롬프트의 예시 이름(민준, 서연 등), (3) 매번 비슷한 조건 → 비슷한 후보.
// 대응: ① 선택지 예시를 프롬프트에서 제거 ② 최근 결과에서 너무 자주 나온 이름을 "피할 이름"으로 자동 전달
//       ③ 요청마다 다른 영감 음절을 제시 ④ 예시 문구를 그대로 쓰지 말라고 명시.
const OVERUSE_WINDOW = 1000;   // 최근 1,000개 결과 기준
const OVERUSE_MAX_NAMES = 40;  // 프롬프트에 넘길 최대 개수
const overuseCache = new Map<string, { at: number; names: string[] }>();

/** 같은 카테고리의 최근 1,000개 결과 중 서로 다른 입력(고객)에게 2번 이상 나온 이름 */
async function getOverusedNames(category: string): Promise<string[]> {
  const hit = overuseCache.get(category);
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.names;
  try {
    const { data, error } = await getAdminClient()
      .from("naming_results")
      .select("name, brief_id, naming_briefs!inner(category, target_name, status)")
      .eq("naming_briefs.category", category)
      .eq("naming_briefs.status", "completed")
      .order("created_at", { ascending: false })
      .limit(OVERUSE_WINDOW);
    if (error) throw error;
    // 같은 외국 이름(예: Alex)이 같은 한국어 표기(알렉스)를 받는 것은 정상이므로, 입력(target_name 또는 brief)별로 센다.
    const owners = new Map<string, Set<string>>();
    for (const row of (data ?? []) as unknown as Array<{ name: string; brief_id: string; naming_briefs: { target_name?: string | null } | null }>) {
      const name = (row.name ?? "").trim();
      if (!name) continue;
      // 외국 이름은 성을 빼고 이름(첫 단어)만 본다: Emma Johnson / Emma Smith → 같은 "emma" → "에마" 중복은 정상
      const owner = (row.naming_briefs?.target_name ?? "").trim().toLowerCase().split(/\s+/)[0] || row.brief_id;
      if (!owners.has(name)) owners.set(name, new Set());
      owners.get(name)!.add(owner);
    }
    const names = [...owners.entries()]
      .filter(([, set]) => set.size >= 2)
      .sort((a, b) => b[1].size - a[1].size)
      .slice(0, OVERUSE_MAX_NAMES)
      .map(([name]) => name);
    overuseCache.set(category, { at: Date.now(), names });
    return names;
  } catch (e) {
    console.error("[naming] overused names lookup failed:", e instanceof Error ? e.message : e);
    return hit?.names ?? [];
  }
}

const SYLLABLES = [
  "건","결","겸","규","노","단","담","대","도","동","라","란","로","루","리","린","마","명","모","무","미","민","바","범","별","보","빈",
  "사","산","상","새","서","석","선","설","성","소","솔","송","수","슬","승","시","신","아","안","여","연","영","예","오","온","완","용",
  "우","운","원","위","유","윤","율","은","이","인","재","정","제","조","주","준","지","진","찬","채","천","초","태","하","한","해","혜","호","화","휘",
];

function pickRandom<T>(arr: readonly T[], n: number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, n);
}

/** 선택지 라벨 끝의 괄호 예시("순수 한글 이름 (하늘, 새벽)")가 결과로 그대로 나오지 않도록 제거 */
function stripExampleParen(text: string): string {
  return text.replace(/\s*[（(][^)）]*[)）]\s*$/, "").trim() || text;
}

function stripTags(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/<[^>]*>/g, "").slice(0, 500);
}

// ─── 표기 필드 안전망 ─────────────────────────────────────
// 외국이름→한국이름에서 모델이 english에 원본 영문 이름(Liam)이나 한글(서준)을 그대로 넣는 일이 있어
// 응답을 내보내기 전에 생성된 한국 이름의 로마자 표기로 바로잡는다.
function normalizeLatinField(
  obj: Record<string, unknown>,
  originalName: string
): Record<string, unknown> {
  const name = typeof obj.name === "string" ? obj.name.trim() : "";
  const english = typeof obj.english === "string" ? obj.english.trim() : "";
  const squash = (v: string) => v.toLowerCase().replace(/[\s\-.']/g, "");
  const original = squash(originalName.trim());
  const originalFirst = squash(originalName.trim().split(/\s+/)[0] ?? "");
  const englishKey = squash(english);
  const wrong =
    !english ||
    hasHangul(english) ||
    (original.length > 0 && (englishKey === original || englishKey === originalFirst));
  if (wrong && name && hasHangul(name)) obj.english = romanizeHangulName(name);
  return obj;
}

// ─── 결과 설명 언어 ───────────────────────────────────────────
// 이름·표기(name, hanja, english, chinese, japanese_kana …)는 그대로 두고,
// 사람이 읽는 설명 필드(meaning, story, five_elements …)만 UI 언어로 생성한다.
const LANG_NAME: Record<string, string> = {
  ko: "한국어",
  en: "English",
  ja: "日本語",
  zh: "中文",
  es: "Español",
  ru: "Русский",
  fr: "Français",
  de: "Deutsch",
  pt: "Português",
  ar: "العربية",
  hi: "हिन्दी",
  vi: "Tiếng Việt",
};

function buildLanguageRule(lang: string): string {
  if (!lang || lang === "ko") return "";
  const name = LANG_NAME[lang] ?? lang;
  return `

[출력 언어 — 최우선 규칙]
아래 설명 필드는 반드시 ${name}로만 작성하세요. 한국어 문장을 섞으면 안 됩니다: meaning, story, fit_reason, phonetic_harmony, caution, connection_analysis, hanja_meaning, five_elements, yinyang, hanja_strokes.
- meaning은 ${name}로 쓴 한 줄~두 줄 요약입니다. 한국어 설명을 만든 뒤 번역하지 말고, 처음부터 ${name}로 쓰세요. 첫 문장만 읽어도 이 이름의 뜻이 드러나야 합니다.
- 표기 필드는 원래 표기를 그대로 유지하세요. 번역·음역·철자 변경 금지: name(설계된 이름), hanja(한자), english(로마자), chinese(중문), chinese_pinyin, japanese_kana, japanese_reading, track, rank_order, risk 필드(low/medium/high), score.
- JSON 키 이름은 위 영어 키를 그대로 유지하세요.
- hanja_strokes는 "旻(8획,火,陰)+俊(9획,木,陽)=17획(陽)" 같은 구조를 유지하세요. 한자·기호·"="·"+"·"("·")"는 그대로 두고, 괄호 안의 단위와 설명만 ${name}로 쓰세요. (예: 영문이면 "旻 (8 strokes, Fire, Yin) + 俊 (9 strokes, Wood, Yang) = 17 strokes (Yang)")
- hanja_meaning은 "한자=뜻" 구조만 유지하고, 뜻 부분은 한국어 독음 없이 ${name}로만 쓰세요. (예: 영문이면 "俊 = outstanding person; 旻 = vast autumn sky")
- five_elements는 "짧은 요약 — 자세한 설명" 형태를 유지하고, 두 부분을 반드시 "—"(em dash 한 글자)로 구분하세요. 요약 부분도 ${name}로 쓰세요. (예: 영문이면 "Wood and Fire in support — the hanja Wood and Fire reinforce each other, and the phonetic consonants ㅁ (Water) and ㅈ (Metal) are complementary as well.")
- 사주·오행 같은 한국 성명학 용어는 ${name} 독자가 이해할 수 있게 풀어 쓰세요(필요하면 한자 용어 병기).
- [한글 금지] 위 설명 필드에는 한글 음절을 쓰지 마세요. 이름(name)·한자(hanja) 자체를 인용할 때만 한글을 씁니다. "획", "상생", "상극", "음양", "오행", "발음오행", "가을하늘", "준걸" 같은 한국어 단어를 그대로 넣지 말고 ${name} 단어로 바꾸세요. (자음 기호 ㄱ·ㅁ·ㅈ 같은 표음 기호는 그대로 써도 됩니다.)
- 위 필드별 예시는 English 기준입니다. ${name}에서는 같은 구조·같은 정보를 ${name}로 쓰세요.
- 출력 형식 안내에 적힌 한국어 예시("예: 旻=가을하늘 민 — 넓고 높은 가을 하늘" 같은 문구)는 형식 참고일 뿐입니다. 그 문구를 그대로 옮기지 말고 같은 정보를 ${name}로 새로 쓰세요.
- ${name} 원어민이 자연스럽게 읽는 문장으로 쓰고, 한국어 어순을 그대로 옮긴 어색한 문장은 피하세요.${lang === "vi" ? `

[Quy tắc riêng cho tiếng Việt]
- Viết bằng tiếng Việt có đầy đủ dấu, câu tự nhiên như người Việt viết, không dịch máy từ tiếng Hàn.
- Trong pronunciation, phonetic_harmony và caution, hãy giải thích cách người Việt đọc tên Hàn Quốc theo âm tiết Latinh và những dấu thanh cần lưu ý (ví dụ: Do-yun đọc như "Đô-yun").
- Nếu tên có nguy cơ bị trêu ở Việt Nam hoặc gợi liên tưởng không hay trong tiếng Việt (đồng âm, từ ngữ thô, liên tưởng buồn), hãy nói rõ trong teasing_risk và caution; nếu không có thì ghi là không có.
- Trong hanja_meaning và five_elements, dùng từ ngữ phổ thông mà người Việt hiểu được (Âm dương, Ngũ hành, Hành Mộc/Hỏa/Thổ/Kim/Thủy), kèm thuật ngữ Hán trong ngoặc khi cần.
- Giữ nguyên cách viết tên (name), chữ Hán (hanja) và phiên âm Latinh (english) theo chuẩn Hàn Quốc; chỉ các câu giải thích mới viết bằng tiếng Việt.
- hanja_strokes viết đúng dạng tiếng Việt: "金(8 nét, Kim, Dương)+露(21 nét, Thủy, Âm)=41 nét (Dương)". Tuyệt đối không dùng chữ "획"; dùng "nét", tên hành bằng tiếng Việt (Kim/Mộc/Thủy/Hỏa/Thổ) và "Âm"/"Dương".
- yinyang viết đúng dạng: "Dương — tổng 41 nét, số lẻ" hoặc "Âm — tổng 24 nét, số chẵn".` : ""}`;
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const rawBrief = body?.brief ?? body;
    const userId: string | undefined = typeof body?.userId === "string" ? body.userId : undefined;
    const clientExclude: string[] = Array.isArray(body?.excludeNames) ? body.excludeNames.filter((n: unknown) => typeof n === "string").slice(0, 60) : [];

    // XSS / 입력값 sanitize
    const brief = rawBrief ? {
      ...rawBrief,
      targetName: stripTags(rawBrief.targetName),
      familyName: stripTags(rawBrief.familyName),
      purpose: stripTags(rawBrief.purpose),
      styleKeywords: stripTags(rawBrief.styleKeywords),
      avoidKeywords: stripTags(rawBrief.avoidKeywords),
      memo: stripTags(rawBrief.memo),
    } : rawBrief;

    if (!brief || !brief.purpose) {
      return new Response(
        `data: ${JSON.stringify({ error: "brief missing" })}\n\n`,
        { status: 400, headers: { "Content-Type": "text/event-stream" } }
      );
    }

    // ─── Rate limiting ────────────────────────────────────────
    const ip = getIp(req);
    const paid = userId ? await isUserPaid(userId) : false;

    if (!paid) {
      const upstash = getFreeLimiter();
      if (upstash) {
        // Upstash 슬라이딩 윈도우: 시간당 5회 (연결 실패 시 in-memory 폴백)
        try {
          const { success, remaining } = await upstash.limit(`naming:${ip}`);
          if (!success) {
            return new Response(
              `data: ${JSON.stringify({ error: "rate_limit", message: "시간당 5회 한도 초과. 잠시 후 다시 시도해 주세요." })}\n\n`,
              { status: 429, headers: { "Content-Type": "text/event-stream", "X-RateLimit-Remaining": String(remaining) } }
            );
          }
        } catch {
          // Upstash 연결 실패 → in-memory 폴백으로 계속 진행
          const { allowed } = rateLimit(`naming:${ip}`, 5, 3600);
          if (!allowed) {
            return new Response(
              `data: ${JSON.stringify({ error: "rate_limit", message: "시간당 5회 한도 초과. 잠시 후 다시 시도해 주세요." })}\n\n`,
              { status: 429, headers: { "Content-Type": "text/event-stream" } }
            );
          }
        }
      } else {
        // Upstash 미설정 → in-memory 폴백: 시간당 5회
        const { allowed } = rateLimit(`naming:${ip}`, 5, 3600);
        if (!allowed) {
          return new Response(
            `data: ${JSON.stringify({ error: "rate_limit", message: "시간당 5회 한도 초과. 잠시 후 다시 시도해 주세요." })}\n\n`,
            { status: 429, headers: { "Content-Type": "text/event-stream" } }
          );
        }
      }
    }
    // ─────────────────────────────────────────────────────────

    const {
      familyName = "",
      category = "child",
      purpose: purposeRaw,
      styleKeywords,
      avoidKeywords = "",
      memo = "",
      targetCountry = "한국",
      preferredScript = "한글",
      targetName = "",
      lang = "ko",
      birthDate = "",
      birthTime = "",
      childOrder = "",
      gender = "",
      originCountry = "",
    } = brief;

    // ─── 카테고리별 프롬프트 분기 ────────────────────────────
    const isKTF   = category === "korean_to_foreign";
    const isFTK   = category === "foreign_to_korean";
    const isBrand = category === "brand";

    // ─── 중복 방지 ───────────────────────────────────────────
    // 외국이름→한국이름의 "변환 방법" 선택지에는 예시 이름이 들어 있어(하늘, 새벽) 결과가 그쪽으로 쏠리므로 제거한다.
    const purpose = isFTK ? stripExampleParen(String(purposeRaw ?? "")) : purposeRaw;
    const overused = await getOverusedNames(String(category));
    const excludeNames = [...new Set([...clientExclude, ...overused])];
    // 발음 기반 변환(외국이름→한국이름, 한국이름→외국이름)과 브랜드는 입력에서 이름이 정해지므로 음절 힌트를 주지 않는다.
    const varietyLine =
      !isFTK && !isKTF && !isBrand
        ? `\n- 이번 설계의 영감 음절(참고용, 자연스러울 때만 활용): ${pickRandom(SYLLABLES, 8).join(", ")}`
        : "";
    const noExampleLine =
      "\n- 안내 문구·예시에 나온 이름/단어(하늘, 새벽, 민준, 서연, 다온, 하린, 아영, 도윤, 태현, 준혁 등)를 그대로 쓰지 말고, 입력 조건에서 새로 설계할 것.";
    // 외국이름→한국이름은 자연스러운 한국 이름(도윤·서준 등)을 쓰는 것이 목표이므로,
    // "예시 이름 금지"를 그대로 적용하면 좋은 이름까지 피한다. 음차 금지 규칙만 남긴다.
    const ftkNoExampleLine =
      "\n- 안내 문구·예시로 든 이름(하늘, 새벽, 이안, 하은 등)을 그대로 복사하지 말고, 같은 결의 다른 이름을 조건에 맞게 설계할 것. 자연스러운 한국 이름 자체를 피할 필요는 없고, 위 '제외할 이름' 목록에 있는 이름만 피하세요.";

    // 결과 설명을 쓸 언어 (ko면 기존과 동일하게 한국어)
    const outputLangName = LANG_NAME[String(lang)] ?? String(lang);
    const langLine =
      String(lang) === "ko"
        ? `- UI 언어: ${lang}`
        : `- UI 언어: ${lang} — 여기 설명 필드(meaning, story, fit_reason, phonetic_harmony, caution, connection_analysis, hanja_meaning)는 ${outputLangName}로 작성`;


    // ─── 사주 오행 계산 (child 또는 birthDate가 입력된 경우 모두 반영) ───
    const sajuText = birthDate
      ? (() => {
          const saju = calcSaju(birthDate, birthTime || undefined);
          return saju ? sajuToPromptText(saju) : "";
        })()
      : "";

    const brandSystemPrompt = `당신은 글로벌 브랜드 네이밍 전문가이자 상표 전략가입니다.

[브랜드 네이밍 철학]
이름은 브랜드의 첫 번째 마케팅입니다. 기억에 남고, 발음하기 쉽고, 트레이드마크로 보호받을 수 있어야 합니다.

[핵심 설계 원칙]
1. 글로벌 발음 가능성 — 한국어·영어·중국어·일본어 화자 모두 쉽게 발음 가능한 이름 우선
2. 상표 차별성 — 기존 유명 브랜드와 유사하거나 충돌 가능성이 있는 이름 회피
3. 도메인 가용성 — .com 도메인 확보 가능성 고려 (짧고 독특한 이름 선호)
4. 기억 용이성 — 2음절 또는 3음절, 반복 패턴, 강한 모음 조합 선호
5. 확장 가능성 — 브랜드가 성장해도 카테고리를 제한하지 않는 이름
6. 의미 안전성 — 세계 주요 언어에서 부정적·저속한 의미 없음 확인
7. 3방향 트랙: rank_order 1=안정형(safe·검증된 스타일), 2=세련형(refined·세련되고 현대적), 3=창의형(creative·독창적·미래지향적)

[3개 후보 다양성 원칙 — 필수]
3개 브랜드명은 반드시 서로 다른 방향성을 가져야 합니다:
- 음절 수가 달라야 함 (예: 2음절·3음절·4음절 혼합)
- 어원 계열이 달라야 함 (한국어 고유어 / 영어·라틴어계 / 조어 등)
- 감성 톤이 달라야 함 (친근함 / 세련됨 / 혁신적)
- 3개 중 2개가 동일하거나 유사한 음절·느낌이면 절대 안 됨

[브랜드명 유형 예시]
- 조어형(invented): Kodak, Häagen-Dazs, Xerox
- 의미형(meaningful): Apple, Amazon, Nest
- 축약형(abbreviated): IBM, BMW, KFC
- 감성형(evocative): Dove, Kindle, Slack
- 고유명(proper noun): Tesla, Nike, Adidas

반드시 유효한 JSON 배열만 반환하세요. 마크다운 코드블록, 주석, 다른 텍스트는 절대 포함하지 마세요.`;

    const brandUserPrompt = `아래 조건으로 브랜드명 후보 3개를 설계해주세요.

[입력 조건]
- 브랜드/서비스 성격: ${purpose}
- 원하는 분위기·키워드: ${styleKeywords || "없음"}
- 피하고 싶은 느낌·단어: ${avoidKeywords || "없음"}
- 주 타깃 국가/언어권: ${targetCountry || "글로벌"}
- 표기 방향: ${preferredScript || "한글+영문 병행"}
- 추가 요청: ${memo || "없음"}
${langLine}
${excludeNames.length > 0 ? `- 제외할 이름 (이미 제안했거나 최근 너무 자주 나온 이름, 반드시 다른 이름 설계): ${excludeNames.join(", ")}` : ""}${varietyLine}${noExampleLine}

[출력 형식 — JSON 배열만, 순수 텍스트로]
[
  {
    "rank_order": 1,
    "track": "safe",
    "name": "브랜드명 (메인 표기)",
    "hanja": "",
    "hanja_meaning": "",
    "hanja_strokes": "",
    "five_elements": "",
    "yinyang": "",
    "english": "영문 표기",
    "chinese": "중문 표기 (음차)",
    "chinese_pinyin": "병음",
    "japanese_kana": "가나 표기",
    "japanese_reading": "로마자 읽기",
    "meaning": "브랜드명의 의미·어원·유래 (2-3문장)",
    "story": "이 이름이 브랜드 정체성을 어떻게 담는지: 발음·기억·확장성·차별성 관점 (3-4문장)",
    "fit_reason": "안정형 트랙으로 선정한 이유 — 시장 내 포지셔닝 관점 (1-2문장)",
    "phonetic_harmony": "글로벌 발음 용이성 분석 — 주요 언어권별 발음 평가 (1-2문장)",
    "teasing_risk": "low",
    "similarity_risk": "low",
    "pronunciation_risk": "low",
    "caution": "상표 등록 또는 도메인 확보 시 주의사항 (1문장)",
    "connection_analysis": "입력하신 브랜드 성격·분위기·타깃 조건이 이 이름에 구체적으로 어떻게 반영되었는지 2-3문장",
    "score": 95
  },
  { "rank_order": 2, "track": "refined", ... },
  { "rank_order": 3, "track": "creative", ... }
]`;

    const ftkSystemPrompt = `당신은 외국 이름의 문화·어원·발음을 깊이 분석하여 한국어로 아름답게 재탄생시키는 전문가입니다.
성명학·한자학·명리학 기반의 한국 작명 원칙과 원본 이름의 문화적 정체성을 동시에 살립니다.

[작명 철학]
이름의 발음과 의미를 한국어 안에서 재해석합니다.
단순 음차(音借)가 아닌, 원본 이름이 담은 문화·가치관·어원이 한국 이름으로 자연스럽게 이어지도록 설계합니다.

[핵심 설계 원칙]
0. 단순 음차(音借) 절대 금지 — 가장 중요한 규칙입니다. 원본 외국 이름을 소리 나는 대로 한글로 옮긴 이름은 결과로 절대 내지 마세요.
   금지 예: Liam→리암, Emma→엠마, Sophia→소피아, Olivia→올리비아, David→데이비드, Michael→마이클, James→제임스, Emily→에밀리, Daniel→다니엘, Alex→알렉스, Chris→크리스, Anna→안나, Maria→마리아, Tom→톰, John→존, Laura→로라
   이런 표기는 한국에서 이름으로 쓰이지 않는 어색한 외래어입니다. 변환 방식을 '발음대로(By pronunciation)'로 골랐더라도 음차가 아니라, 원본 발음의 첫소리·어감·리듬만 자연스럽게 살린 진짜 한국 이름을 설계하세요.
   좋은 방향: Liam→이안·도윤·시우·서준, Emma→하은·서연·지안·수아, Sophia→서윤·채원·예린, Olivia→유하·아린·가은, David→도현·지훈·민준, Michael→시온·준서
   (위 예시는 방향 설명용입니다. 그대로 복사하지 말고, 같은 결의 다른 이름을 조건에 맞게 새로 설계하세요.)
1. 원본 이름 분석 (필수) — 원본 이름의 언어권·어원·의미·문화적 맥락을 먼저 파악
   예) Emma(독일어 Ermen=전체, 강인함), Liam(아일랜드어, 강한 의지·보호자), Sakura(일본어, 벚꽃)
2. 실제 한국인이 쓰는 이름 — 반드시 지금 한국에서 실제로 짓고 부르는 자연스럽고 세련된 한국 이름으로 설계하세요. 한자 이름이 기본이고(변환 방식이 '순수 한글 이름'이면 한자 없이 순수 한글 이름으로), 성씨와 붙여 읽었을 때 한국 사람 이름으로 자연스럽게 들려야 합니다.
   남성 예: 서준·도윤·이안·하준·시우·지훈·민준·예준·주원·건우·지환·태오·시온
   여성 예: 지안·서연·하은·서윤·지우·채원·수아·지아·예린·아린·다인·윤서·유하
   중성 예: 지안·하은·시온·다온·유하·은우
3. 의미 기반 한국 이름 재설계 — 원본 이름의 뜻을 한자로 재해석하여 새 이름 설계 (원본의 어원·인상이 이름의 뜻·스토리에 드러나야 함)
4. 한자 오행·획수 분석 (필수) — 각 한자의 오행(木火土金水)·획수·음양 반드시 명시
   - 오행 상생: 木→火→土→金→水→木 (권장) / 오행 상극: 가능하면 회피
5. 성씨 음운 조화 — 성씨가 있을 경우 성씨와의 발음·리듬 조화 최우선
6. 놀림감·부정적 연상 필터 — 한국어에서 이상하거나 웃음거리가 될 수 있는 조합 완전 배제
7. 자연스러움 최우선 — 이름만 읽어도 한국 사람 이름이어야 합니다. 어색한 외래어 표기, 성씨와 붙였을 때 굴러가지 않는 조합, 성별과 어긋나는 이름은 버리세요. 빈출 이름이라도 자연스러운 한국 이름이면 좋습니다. 단, 요청에 포함된 '제외할 이름' 목록은 반드시 피하세요.
8. 3방향 트랙 분리 — rank_order 1=발음 결 살림(safe), 2=의미 중심(refined), 3=창의 재해석(creative)

[트랙별 설계 방향]
- safe(발음 결 살림): 원본 이름의 첫소리·모음·어감을 한국 이름의 음운으로 자연스럽게 옮긴 한국식 이름 — 단순 음차 금지. 리암·엠마 같은 표기가 아니라 이안·하은·도윤처럼 실제로 쓰는 이름으로.
- refined(의미 중심): 원본 이름의 뜻을 한자로 재해석한 완전한 한국 이름 (발음 유사성 불필요)
- creative(창의 재해석): 원본 이름의 문화·정서를 한국적 감성으로 새롭게 변환 (발음·의미 모두 자유롭게)

[로마자 표기 규칙 — 필수]
- english 필드에 원본 외국 이름(Liam, Emma …)을 그대로 적지 마세요. 반드시 생성한 한국 이름의 표준 한국식 로마자 표기를 적습니다.
  예) 서준→Seo-jun, 도윤→Do-yun, 지안→Ji-an, 하은→Ha-eun, 이안→I-an, 시우→Si-u, 채원→Chae-won
- 음절은 하이픈으로 잇고 각 음절 첫 글자만 대문자로 씁니다(Seo-jun O / Seojun X / seo-jun X). 성씨가 주어지면 'Kim Seo-jun'처럼 성을 앞에 붙여 씁니다.
- chinese는 생성한 한국 이름 한자의 중국어 독음, chinese_pinyin은 그 병음입니다. 원본 영문 이름을 넣지 마세요.
- japanese_kana는 생성한 한국 이름의 가나 표기(예: ソジュン), japanese_reading은 그 로마자 읽기입니다.

[출력 전 자기 점검 — 반드시]
- name이 원본 이름을 한글로 음차한 것(리암·엠마·소피아 …)인가? → 버리고 다시 설계하세요.
- english가 원본 영문 이름과 같은가? → 한국 이름의 로마자 표기로 고치세요.
- 세 후보가 모두 실제 한국인이 쓸 법한 자연스러운 이름인가? → 아니라면 다시 설계하세요.

[언어권별 문화 분석 가이드]
- 영어권: 성경 어원(히브리어), 라틴어, 게르만어 계열 구분하여 어원 의미 파악
- 일본어: 한자 이름이면 해당 한자 의미 직접 활용 가능, 가나 이름은 발음·계절·자연 연상 반영
- 중국어: 한자 이름이면 해당 한자를 한국 한자음으로 변환 후 새 이름 설계
- 유럽어(프랑스·스페인·이탈리아 등): 라틴어 어원 추적하여 의미 반영
- 아랍어: 의미 중심(신앙·덕목·자연) — 발음보다 뜻 중심 재해석 권장
- 출신 국가가 명시된 경우, 이름 철자만으로 어원을 추측하지 말고 해당 국가의 언어·문화권을 최우선 기준으로 어원·의미를 분석할 것 (예: 같은 "Maria"라도 출신 국가가 필리핀/스페인/러시아인지에 따라 문화적 맥락이 다름)

[성별 작명 원칙 — 필수 준수]
- 남성(남자/male): 강하고 듬직한 느낌의 한자·음운 우선
  한자: 강할 강(强), 클 대(大), 빛날 환(煥), 굳셀 건(健), 씩씩할 웅(雄) 계열
  음운: 받침이 있는 묵직한 음절 선호 (현·준·민·혁·진·우 등)
- 여성(여자/female): 우아하고 섬세한 느낌의 한자·음운 우선
  한자: 아름다울 미(美), 빛날 영(英), 봄 춘(春), 맑을 청(淸), 부드러울 유(柔) 계열
  음운: 모음이 풍부하고 부드러운 음절 선호 (연·윤·아·서·혜·나 등)
- 중성(neutral): 성별 구분 없이 자연스러운 현대 한국 이름 — 밝을 하(夏), 온화할 온(溫) 등 중성적 계열
반드시 지정된 성별에 맞는 한자·음운을 사용할 것. 아래 "이름 스타일" 지시가 성별과 다르면(예: 남성이지만 여성적인 이름 희망) 스타일 지시를 우선 반영하되, caution 필드에 그 사실을 명시할 것.

[사주(생년월일) 기반 오행 보완 — birthDate가 주어진 경우 필수 반영]
입력 조건에 사주팔자 분석이 포함되어 있다면, 부족한 오행을 보완하거나 강한 오행과 상생하는 한자를 우선 선택하고, story 필드에 사주 오행을 어떻게 반영했는지 반드시 설명할 것.

[3개 후보 다양성 원칙 — 필수]
3개 이름 후보는 반드시 서로 뚜렷하게 달라야 합니다:
- 음절 구성이 달라야 함 (2음절·3음절 혼합, 또는 각각 다른 받침 구조)
- 한자 계열이 달라야 함 (천지인·자연·덕목·의지 계열 각각)
- 감성 방향이 달라야 함 — safe=발음 친숙, refined=의미 깊음, creative=새로운 해석
- 3개 중 2개의 이름이 같은 음절이나 비슷한 느낌이면 절대 안 됨

반드시 유효한 JSON 배열만 반환하세요. 마크다운 코드블록, 주석, 다른 텍스트는 절대 포함하지 마세요.`;

    const ftkUserPrompt = `아래 외국 이름을 한국 이름으로 재탄생시켜주세요. 이름 후보 3가지를 설계해주세요.

[입력 조건]
- 원본 외국 이름: ${targetName || "없음"}
- 성씨: ${familyName || "없음"}
- 국적/출신 국가: ${originCountry || "미지정"} ← 명시된 경우 이 국가의 언어·문화권을 기준으로 어원·의미를 분석할 것
- 성별: ${gender || "미지정"} ← 반드시 이 성별에 맞는 한자·음운으로 설계할 것
- 변환 방식 선택: ${purpose || "없음"} ← 이 문구는 설계 방향일 뿐입니다. '발음대로(By pronunciation)'를 골랐더라도 원본 이름을 한글 음차(리암·엠마)하라는 뜻이 아닙니다.
- 이름 스타일·분위기 (남성적/여성적/혼용 및 성격): ${styleKeywords || "없음"}
- 피하고 싶은 느낌: ${avoidKeywords || "없음"}
- 추가 메모: ${memo || "없음"}
${langLine}
${excludeNames.length > 0 ? `- 제외할 이름 (이미 제안했거나 최근 너무 자주 나온 이름, 반드시 다른 이름 설계): ${excludeNames.join(", ")}` : ""}${varietyLine}${ftkNoExampleLine}
${sajuText ? `\n${sajuText}` : ""}

[출력 형식 — JSON 배열만, 순수 텍스트로]
[
  {
    "rank_order": 1,
    "track": "safe",
    "name": "한국 이름 — 실제 한국인이 쓰는 자연스러운 이름 (절대 금지: 리암·엠마 같은 음차)",
    "hanja": "漢字 (해당 없으면 빈 문자열)",
    "hanja_meaning": "한자 각 글자의 뜻을 구체적으로 (예: 旻=가을하늘 민 — 넓고 높은 가을 하늘, 俊=준걸 준 — 재능이 빼어난 사람)",
    "hanja_strokes": "획수 상세 (예: 旻(8획,火,陰)+俊(9획,木,陽)=17획(陽))",
    "five_elements": "오행 분석 (예: 火木 상생 — 화생목(火生木) / 발음오행: ㅁ(水)·ㅈ(金) 상생)",
    "yinyang": "음양 판단 (예: 陽 — 총획 17획 홀수)",
    "english": "생성한 한국 이름의 한국식 로마자 표기 (예: Seo-jun) — 원본 영문 이름을 그대로 쓰면 안 됨",
    "chinese": "한국 이름 한자의 중국어 독음 (예: 徐俊)",
    "chinese_pinyin": "위 중국어 독음의 병음",
    "japanese_kana": "한국 이름의 가나 표기 (예: ソジュン)",
    "japanese_reading": "가나 표기의 로마자 읽기",
    "meaning": "이름 전체의 뜻을 구체적으로 (3-4문장, 필수): (1)각 한자/음절이 담은 뜻 (2)그 뜻들이 합쳐졌을 때의 전체 의미 (3)원본 외국 이름의 어원·의미와 정확히 어떻게 연결되는지 — '좋은 이름입니다' 같은 추상적 서술 금지, 반드시 구체적 근거 제시",
    "story": "원본 이름 어원 분석 → 한국 이름 설계 과정 상세 설명 (3-4문장): 원본 언어권 문화·어원 → 단순 음차를 피하고 어떤 음운·어감을 살렸는지 → 한자 선택 이유 → 오행·획수·성씨 조화 → (생년월일 입력 시) 사주 오행 보완 반영",
    "fit_reason": "이 트랙(발음 결 살림)으로 선정한 이유 (1-2문장)",
    "phonetic_harmony": "성씨+이름 음운 조화 분석 (1문장)",
    "teasing_risk": "low",
    "similarity_risk": "low",
    "pronunciation_risk": "low",
    "caution": "주의사항 — 발음 어색함·놀림 가능성·혼동 위험 등 (1문장)",
    "connection_analysis": "원본 이름 '${targetName || "해당 이름"}'의 문화·어원·의미가 이 한국 이름에 어떻게 담겼는지 구체적 설명 (2-3문장)",
    "score": 95
  },
  { "rank_order": 2, "track": "refined", ... },
  { "rank_order": 3, "track": "creative", ... }
]`;

    const systemPrompt = isBrand
      ? brandSystemPrompt
      : isKTF
      ? `당신은 한국 이름의 의미와 철학을 세계 언어로 아름답게 재탄생시키는 전문가입니다.

[작명 철학]
발음이 아닌 의미로 잇는 이름 설계. 한국 이름의 정수를 세계 무대에 전달합니다.

[작명 원칙]
1. 한국 이름의 발음은 참고만 한다 — 발음 비슷한 외국 이름을 찾는 것이 아님
2. 이름의 뜻과 의미를 핵심으로 반영한다 — 한국 이름이 담은 가치관·바람·철학을 외국어로 재해석
3. 해당 언어권에서 자연스럽게 통용되는 실존 이름을 생성한다 — 조어(造語)가 아닌 실제 사용되는 이름
4. 발음이 달라도 의미가 통하는 이름 우선 선정
5. 각 이름마다 한국 이름과의 의미적 연결고리를 구체적으로 설명한다
6. 3방향 트랙: rank_order 1=가장 자연스러운(safe), 2=세련된(refined), 3=독특한(creative)

[성별 작명 원칙 — 필수 준수]
- 여자(female): 해당 언어권에서 명확히 여성 이름으로 인식되는 이름만 추천
  예) 일본어: 하루카(春花), 유이(結衣), 아오이(葵) — 시즈카(静香)는 여성명이나 남성명과 혼용되므로 주의
  예) 영어: Sophie, Emma, Claire 계열
  예) 중국어: 怡, 雯, 婷 계열 이름
- 남자(male): 해당 언어권에서 명확히 남성 이름으로 인식되는 이름만 추천
- 중성(neutral): 성별 구분 없이 사용 가능한 젠더 뉴트럴 이름
- 성별 미지정: 해당 언어권에서 가장 자연스럽고 보편적인 이름 추천

성별이 지정된 경우, 해당 언어권의 문화·관습에서 그 성별로 명확히 인식되는 이름만 선정할 것.
성별이 애매한 이름(예: 일본어의 남녀 공용명)은 caution 필드에 반드시 명시할 것.

[악명 높은 인물·놀림감 이름 필터 — 필수]
- 해당 언어권에서 범죄자·독재자·역사적 악인으로 유명한 인물과 동일하거나 매우 유사한 이름은 절대 추천 금지
- 해당 언어권에서 놀림감이 되거나 조롱받는 이름, 부정적 연상이 강한 이름은 사용 금지
- 지나치게 유명한 현역 연예인·스포츠 스타와 동일한 이름도 피할 것 (혼동 소지)
- caution 필드에 주의가 필요한 경우 반드시 명시

[3개 후보 다양성 원칙 — 필수]
3개 이름 후보는 반드시 서로 뚜렷하게 달라야 합니다:
- 음운·음절 구조가 달라야 함 (예: 짧은 2음절·길고 부드러운 3음절·독특한 이름 혼합)
- 어원·문화권 계열이 달라야 함 (라틴계 / 게르만계 / 히브리계 / 동아시아 전통 등)
- 감성 방향이 달라야 함 — safe=자연스럽고 통용되는, refined=세련·현대적, creative=개성·독창성
- 3개 중 2개가 같은 어원 계열이거나 비슷한 느낌이면 절대 안 됨

반드시 유효한 JSON 배열만 반환하세요. 마크다운 코드블록, 주석, 다른 텍스트는 절대 포함하지 마세요.`
      : isFTK
      ? ftkSystemPrompt
      : `당신은 대한민국 최고 수준의 작명 전문가이자 성명학·명리학·한자학 전문가입니다.

[작명 철학]
이름은 평생의 선물입니다. 단순 생성이 아닌 정밀 설계입니다.

[핵심 설계 원칙]
1. 성씨+이름 음운 조화 — 성씨의 종성·두음·운율을 분석하여 전체 이름이 자연스럽고 리듬감 있게 흐르도록 설계
2. 한자 오행 획수 분석 (필수) — 각 한자의 정확한 획수와 오행(木火土金水)을 반드시 명시하고, 이름 전체 오행의 상생/상극 관계를 분석할 것
   - 오행 상생: 木→火→土→金→水→木 (이름에 반영 권장)
   - 오행 상극: 木→土, 火→金, 土→水, 金→木, 水→火 (가능하면 회피)
   - 획수 음양: 홀수=陽, 짝수=陰 — 이름 전체 획수의 음양 균형 검토
3. 발음오행 (자음 기준): ㄱㅋ=木, ㄴㄷㅌㄹ=火, ㅇㅎ=土, ㅅㅈㅊ=金, ㅁㅂㅍ=水
   — 한자 오행과 발음 오행이 일치하거나 상생 관계이면 더욱 좋은 이름
4. 놀림감·발음 어색함 필터링 — 동물명·욕설·부정적 연상·발음 꼬임·이중 의미를 완전 차단
5. 흔한 이름 배제 — 도윤·서준·하준·지우·하윤·지호·시우 등 출생 빈출 이름 사용 금지
6. 3방향 트랙 분리 — rank_order 1=안정형(safe), 2=세련형(refined), 3=창의형(creative)으로 각기 다른 방향성 설계

[한자 획수 작성 규칙]
- hanja_strokes 필드 예시: "旻(8획,火,陰)+俊(9획,木,陽)=17획(陽)"
- five_elements 필드 예시: "火木 상생 조화 — 화생목(火生木) / 발음오행: ㅁ(水)·ㅈ(金) 상생"
- yinyang 필드 예시: "陽 (총획 17획, 홀수)" 또는 "陰 (총획 14획, 짝수)"
- 획수가 불확실한 한자는 절대 임의로 기재하지 말고, 가장 많이 쓰이는 이름용 한자를 선택할 것

[성별 작명 원칙]
- 남성(남자/male): 강하고 듬직한 느낌의 이름
  예시 스타일 → "오태현", "김민준", "박도윤"
  한자: 강할 강(强), 클 대(大), 빛날 환(煥), 굳셀 건(健), 씩씩할 웅(雄) 계열 우선
  음운: 받침이 있는 묵직한 음절 선호 (현·준·민·혁·진·우 등)

- 여성(여자/female): 우아하고 섬세한 느낌의 이름
  예시 스타일 → "이아영", "김서연", "박지윤"
  한자: 아름다울 미(美), 빛날 영(英), 봄 춘(春), 맑을 청(淸), 부드러울 유(柔) 계열 우선
  음운: 모음이 풍부하고 부드러운 음절 선호 (연·윤·아·서·혜·나 등)

- 중성(neutral): 부드럽고 현대적인 느낌
  예시 스타일 → "조하린", "김다온", "이새벽"
  한자: 밝을 하(夏), 이슬 린(璘), 새벽 새(曙), 온화할 온(溫), 모을 집(集) 계열 우선
  음운: 성별 구분 없이 자연스러운 현대 한국어 이름

성별이 지정된 경우 반드시 해당 성별에 맞는 계열의 한자와 이름 구성을 사용할 것.
성별이 다른 요청이라면 이름 구성과 한자 선택이 반드시 달라야 한다.
성씨와의 음운 조화를 최우선으로 검토하고, 발음이 자연스럽게 이어지는 이름만 추천할 것.

[3개 후보 다양성 원칙 — 필수]
3개 이름 후보는 반드시 서로 뚜렷하게 달라야 합니다:
- 음절 구성이 달라야 함 (예: 2음절·3음절 혼합, 또는 각각 다른 받침 구조)
- 한자 계열이 달라야 함 (天·地·人 계열, 자연·덕목·의지 계열 등을 다양하게)
- 감성 방향이 달라야 함 — 안정형은 전통·안정감, 세련형은 현대적·도시적, 창의형은 독창적·개성 있는 느낌
- 3개 중 2개의 이름이 같은 음절이나 비슷한 느낌이면 절대 안 됨 (예: "민준"·"민혁" 처럼 첫 음절 반복 금지)

반드시 유효한 JSON 배열만 반환하세요. 마크다운 코드블록, 주석, 다른 텍스트는 절대 포함하지 마세요.`;

    const ktfUserPrompt = `아래 한국 이름을 의미 중심으로 외국어 이름 후보 3개로 재탄생시켜주세요.

[입력 조건]
- 한국 이름 (참고용): ${targetName || "없음"}
- 이름의 뜻/의미 (핵심 반영 요소): ${purpose}
- 성별: ${gender || "미지정"} ← 반드시 성별에 맞는 이름만 추천할 것 (여자=여성 이름, 남자=남성 이름, 중성=젠더 뉴트럴)
- 원하는 언어권: ${targetCountry || styleKeywords || "영어권"}
- 원하는 분위기: ${styleKeywords || "없음"}
- 추가 메모: ${memo || "없음"}
${langLine}
${excludeNames.length > 0 ? `- 제외할 이름 (이미 제안했거나 최근 너무 자주 나온 이름, 반드시 다른 이름 설계): ${excludeNames.join(", ")}` : ""}${varietyLine}${noExampleLine}

[출력 형식 — JSON 배열만, 순수 텍스트로]
[
  {
    "rank_order": 1,
    "track": "safe",
    "name": "외국이름 (메인으로 표시될 이름)",
    "hanja": "",
    "hanja_meaning": "",
    "hanja_strokes": "",
    "five_elements": "",
    "english": "현지 발음 표기 (로마자)",
    "chinese": "한국어로 읽으면 (음차)",
    "chinese_pinyin": "",
    "japanese_kana": "${targetCountry || styleKeywords || "영어"}",
    "japanese_reading": "언어명 예: English / Français / 日本語",
    "meaning": "이름의 의미 (2-3문장)",
    "story": "한국 이름 '${targetName || "해당 이름"}'과의 의미적 연결 설명 (3-4문장) — 왜 이 이름이 한국 이름의 정수를 담는지",
    "fit_reason": "이 트랙(가장 자연스러운)으로 선정한 이유 (1-2문장)",
    "phonetic_harmony": "해당 언어권에서의 사용 적합성 (1문장)",
    "teasing_risk": "low",
    "similarity_risk": "low",
    "pronunciation_risk": "low",
    "caution": "이 이름을 선물받는 당신에게 — 짧은 선물 메시지 (1문장)",
    "connection_analysis": "한국 이름의 의미·가치관이 어떻게 이 외국 이름으로 재탄생했는지 구체적 설명 (2-3문장)",
    "score": 95
  },
  { "rank_order": 2, "track": "refined", ... },
  { "rank_order": 3, "track": "creative", ... }
]`;

    const standardUserPrompt = `아래 조건으로 이름 후보 3개를 설계해주세요.

[입력 조건]
- 카테고리: ${CATEGORY_LABEL[category] ?? category}
- 이름 대상: ${targetName || "없음"}
- 성별: ${gender || "미지정"}
- 성씨: ${familyName || "없음"}
- 목적: ${purpose}
- 원하는 분위기: ${styleKeywords || "없음"}
- 피하고 싶은 느낌: ${avoidKeywords || "없음"}
- 주 사용 국가/언어권: ${targetCountry}
- 표기 방향: ${preferredScript}
- 추가 메모: ${memo || "없음"}
- 아이 순서: ${childOrder || "없음"}
- 생년월일: ${birthDate || "미입력"}
- 태어난 시간: ${birthTime || "미입력"}
${langLine}
${excludeNames.length > 0 ? `- 제외할 이름 (이미 제안했거나 최근 너무 자주 나온 이름, 반드시 다른 이름 설계): ${excludeNames.join(", ")}` : ""}${varietyLine}${noExampleLine}
${sajuText ? `\n${sajuText}` : ""}

[출력 형식 — JSON 배열만, 순수 텍스트로]
[
  {
    "rank_order": 1,
    "track": "safe",
    "name": "한글이름",
    "hanja": "漢字 (해당 없으면 빈 문자열)",
    "hanja_meaning": "한자 각 글자의 뜻 (예: 旻=가을하늘 민, 俊=준걸 준)",
    "hanja_strokes": "획수 상세 (예: 旻(8획,火,陰)+俊(9획,木,陽)=17획(陽))",
    "five_elements": "오행 분석 (예: 火木 상생 — 화생목(火生木) / 발음오행: ㅁ(水)·ㅈ(金) 상생)",
    "yinyang": "음양 판단 (예: 陽 — 총획 17획 홀수 / 또는 陰 — 총획 14획 짝수)",
    "english": "로마자 표기",
    "chinese": "중문 표기",
    "chinese_pinyin": "병음",
    "japanese_kana": "가나 표기",
    "japanese_reading": "로마자 읽기",
    "meaning": "이름 전체 의미 (2-3문장)",
    "story": "설계 배경: 성씨 음운 조화·한자 오행·획수 음양·사주 보완·방향성 포함 (3-4문장)",
    "fit_reason": "이 트랙(안정형)으로 선정한 이유 (2문장)",
    "phonetic_harmony": "성씨+이름 음운 조화 분석 + 발음오행 (1-2문장)",
    "teasing_risk": "low",
    "similarity_risk": "low",
    "pronunciation_risk": "low",
    "caution": "주의사항 (1문장)",
    "connection_analysis": "입력하신 목적·분위기·성씨 조건이 이 이름에 구체적으로 어떻게 반영되었는지 2-3문장 설명",
    "score": 95
  },
  { "rank_order": 2, "track": "refined", ... },
  { "rank_order": 3, "track": "creative", ... }
]`;

    const userPrompt = isBrand ? brandUserPrompt : isKTF ? ktfUserPrompt : isFTK ? ftkUserPrompt : standardUserPrompt;

    // 설명 필드를 UI 언어로 생성하도록 시스템 프롬프트에 출력 언어 규칙을 덧붙인다. (ko는 기존과 동일)
    const languageRule = buildLanguageRule(String(lang));
    const finalSystemPrompt = languageRule ? `${systemPrompt}${languageRule}` : systemPrompt;

    const streamResponse = await getOpenAI().chat.completions.create({
      model: "gpt-4o",
      messages: [
        { role: "system", content: finalSystemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.75,
      max_tokens: 2800,
      stream: true,
    });

    const encoder = new TextEncoder();

    const readable = new ReadableStream({
      async start(controller) {
        let fullText = "";

        // ── 증분 JSON 파싱 상태 ───────────────────────────────
        let inArray = false;   // '[' 를 만났는지
        let inString = false;  // 문자열 내부인지
        let escape = false;    // 이스케이프 문자 다음인지
        let braceDepth = 0;    // 현재 중괄호 깊이
        let objectStart = 0;   // 현재 name 객체 시작 위치
        let namesSent = 0;     // 전송한 이름 수

        try {
          for await (const chunk of streamResponse) {
            const delta = chunk.choices[0]?.delta?.content ?? "";
            if (!delta) continue;

            // 한 글자씩 파싱해서 완성된 이름 객체 즉시 전송
            for (const char of delta) {
              const pos = fullText.length;
              fullText += char;

              // 이스케이프 처리
              if (escape) { escape = false; continue; }
              if (char === "\\" && inString) { escape = true; continue; }

              // 문자열 경계
              if (char === '"') { inString = !inString; continue; }
              if (inString) continue;

              // 배열 시작 '[' 이전은 무시
              if (!inArray) {
                if (char === "[") inArray = true;
                continue;
              }

              // 중괄호 깊이 추적
              if (char === "{") {
                if (braceDepth === 0) objectStart = pos; // name 객체 시작
                braceDepth++;
              } else if (char === "}") {
                braceDepth--;
                if (braceDepth === 0) {
                  // name 객체 하나 완성 → 즉시 파싱 후 전송
                  const objStr = fullText.slice(objectStart);
                  try {
                    const nameObj = normalizeLatinField(JSON.parse(objStr), String(targetName ?? ""));
                    controller.enqueue(
                      encoder.encode(
                        `data: ${JSON.stringify({ name: nameObj, index: namesSent })}\n\n`
                      )
                    );
                    namesSent++;
                  } catch {
                    // 파싱 실패 시 done 이벤트 fallback 에서 처리
                  }
                }
              }
            }
          }

          // 최종 전체 파싱 (fallback + done 신호)
          const cleaned = fullText
            .replace(/^```(?:json)?\s*/i, "")
            .replace(/```\s*$/i, "")
            .trim();
          const results = (JSON.parse(cleaned) as Array<Record<string, unknown>>).map((r) =>
            r && typeof r === "object" ? normalizeLatinField(r, String(targetName ?? "")) : r
          );
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ done: true, results })}\n\n`)
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : "parse failed";
          console.error("[naming stream error]", msg, "\nRaw:", fullText.slice(0, 400));
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ error: msg })}\n\n`)
          );
        } finally {
          controller.close();
        }
      },
      cancel() {
        streamResponse.controller.abort();
      },
    });

    return new Response(readable, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    console.error("[naming route error]", error);
    return new Response(
      `data: ${JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" })}\n\n`,
      { status: 500, headers: { "Content-Type": "text/event-stream" } }
    );
  }
}
