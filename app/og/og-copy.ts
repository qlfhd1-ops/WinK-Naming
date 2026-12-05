import type { AppLang } from "@/lib/lang-config";

/**
 * 언어별 OG 이미지 문구.
 * — headline: 두 줄로 나눠 렌더링한다(줄바꿈 위치를 직접 지정해 어색한 자동 줄바꿈을 막는다).
 * — 폰트 크기는 문구 길이에 맞춰 언어별로 조정한다(넘침 방지).
 */
export type OgCopy = {
  /** 이미지 우상단 언어·국가 표기 */
  chip: string;
  /** 메인 문구(2줄) */
  headline: [string, string];
  /** 설명(1~2줄) — 줄바꿈 위치를 직접 지정한다. */
  desc: string[];
  /** 이름 카드 라벨(한글 · 한자 · 로마자) */
  labels: [string, string, string];
  /** 메인 문구 폰트 크기(px) */
  headlineSize: number;
  /** 오른쪽→왼쪽 언어 여부 */
  rtl?: boolean;
};

export const NAME_CARD = {
  hangul: "도윤",
  hanja: "道潤",
  roman: "Do-yun",
} as const;

export const OG_COPY: Record<AppLang, OgCopy> = {
  ko: {
    chip: "한국어 · 대한민국",
    headline: ["한국인의 이름을,", "한국의 방식으로."],
    desc: ["음운 · 한자 · 오행으로 설계하는 한국식 작명 서비스"],
    labels: ["한글", "한자", "로마자"],
    headlineSize: 62,
  },
  en: {
    chip: "English · Global",
    headline: ["A Korean name,", "designed for you."],
    desc: ["Phonetics, hanja and ohaeng —", "Korean names, designed for the world."],
    labels: ["Hangul", "Hanja", "Romanized"],
    headlineSize: 62,
  },
  ja: {
    chip: "日本語 · 日本",
    headline: ["韓国名を、", "韓国のやり方で。"],
    desc: ["音韻・漢字・五行で設計する韓国式の命名サービス"],
    labels: ["ハングル", "漢字", "ローマ字"],
    headlineSize: 58,
  },
  zh: {
    chip: "中文 · 中国",
    headline: ["韩国名字，", "以韩国的方式设计。"],
    desc: ["结合音韵、汉字与五行的韩国式取名服务"],
    labels: ["韩文", "汉字", "罗马字"],
    headlineSize: 56,
  },
  es: {
    chip: "Español · España",
    headline: ["Un nombre coreano,", "diseñado para ti."],
    desc: ["Fonética, hanja y ohaeng: un nombre con significado."],
    labels: ["Hangul", "Hanja", "Romanización"],
    headlineSize: 54,
  },
  ru: {
    chip: "Русский · Россия",
    headline: ["Корейское имя,", "созданное для вас."],
    desc: ["Фонетика, ханджа и пять элементов —", "имя со смыслом."],
    labels: ["Хангыль", "Ханджа", "Романизация"],
    headlineSize: 52,
  },
  fr: {
    chip: "Français · France",
    headline: ["Un prénom coréen,", "pensé pour vous."],
    desc: ["Phonétique, hanja et ohaeng :", "un prénom qui a du sens."],
    labels: ["Hangeul", "Hanja", "Romanisation"],
    headlineSize: 54,
  },
  ar: {
    chip: "العربية · العالم العربي",
    headline: ["اسم كوري،", "مصمَّم لك."],
    desc: ["بالصوتيات والهانجا والعناصر الخمسة", "اسم بمعنى عميق."],
    labels: ["هانغول", "هانجا", "رومنة"],
    headlineSize: 62,
    rtl: true,
  },
  hi: {
    chip: "हिन्दी · भारत",
    headline: ["आपके लिए बना", "कोरियाई नाम।"],
    desc: ["ध्वनि, हांजा और पाँच तत्वों के साथ — अर्थ से भरा नाम।"],
    labels: ["हंगुल", "हांजा", "रोमन"],
    headlineSize: 56,
  },
  vi: {
    chip: "Tiếng Việt · Việt Nam",
    headline: ["Tên Hàn Quốc,", "thiết kế riêng cho bạn."],
    desc: ["Ngữ âm, hanja và ngũ hành — một cái tên đầy ý nghĩa."],
    labels: ["Hangul", "Hanja", "Phiên âm"],
    headlineSize: 50,
  },
};
