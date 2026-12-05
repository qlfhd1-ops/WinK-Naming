import { readFile } from "node:fs/promises";
import path from "node:path";
import type { AppLang } from "@/lib/lang-config";

/**
 * OG 이미지용 폰트 로더.
 *
 * `next/og`(Satori)는 WOFF2를 읽지 못하고, 기본 폰트에는 한글·한자·아랍어·데바나가리·베트남어 성조가 없다.
 * 그래서 스크립트별 Noto Sans TTF를 저장소에 두고(fonts/), 언어에 필요한 것만 골라 넘긴다.
 * 파일은 next.config.ts 의 outputFileTracingIncludes 로 배포 번들에 포함된다.
 */
const FONT_DIR = path.join(process.cwd(), "app", "og", "assets", "fonts");

type LoadedFont = {
  name: string;
  data: ArrayBuffer;
  weight: 400 | 700;
  style: "normal";
};

const fontCache = new Map<string, ArrayBuffer>();

async function loadFontFile(file: string): Promise<ArrayBuffer> {
  const cached = fontCache.get(file);
  if (cached) return cached;
  const buf = await readFile(path.join(FONT_DIR, file));
  const data = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  fontCache.set(file, data);
  return data;
}

async function family(name: string, file: string): Promise<LoadedFont[]> {
  const [regular, bold] = await Promise.all([
    loadFontFile(`${file}-Regular.ttf`),
    loadFontFile(`${file}-Bold.ttf`),
  ]);
  return [
    { name, data: regular, weight: 400, style: "normal" },
    { name, data: bold, weight: 700, style: "normal" },
  ];
}

/** 언어별 폰트 묶음 — 라틴(Noto Sans)을 먼저 두고, 부족한 글자만 스크립트 폰트로 폴백한다. */
export async function getFontsForLang(lang: AppLang): Promise<LoadedFont[]> {
  const latin = await family("NotoSans", "NotoSans");
  const nameCard = await family("NameKR", "NotoSansKRName"); // 이름 카드의 도윤·道潤

  switch (lang) {
    case "ko":
      return [...latin, ...(await family("KR", "NotoSansKR"))];
    case "ja":
      return [...latin, ...(await family("JP", "NotoSansJP")), ...nameCard];
    case "zh":
      return [...latin, ...(await family("SC", "NotoSansSC")), ...nameCard];
    case "ar":
      return [...latin, ...(await family("Arabic", "Cairo")), ...nameCard];
    case "hi":
      return [...latin, ...(await family("Devanagari", "NotoSansDevanagari")), ...nameCard];
    default:
      return [...latin, ...nameCard];
  }
}

/** CSS fontFamily 문자열(폰트 배열 순서와 같게). */
export function fontFamilyForLang(lang: AppLang): string {
  switch (lang) {
    case "ko":
      return "NotoSans, KR";
    case "ja":
      return "NotoSans, JP, NameKR";
    case "zh":
      return "NotoSans, SC, NameKR";
    case "ar":
      return "NotoSans, Arabic, NameKR";
    case "hi":
      return "NotoSans, Devanagari, NameKR";
    default:
      return "NotoSans, NameKR";
  }
}

const LOGO_PATH = path.join(process.cwd(), "app", "og", "assets", "wink-logo-full.png");
let logoCache: string | null = null;

/** 이름 카드에 얹는 로고(한옥·달·윙크네이밍 락업)를 data URI 로. */
export async function getLogoDataUri(): Promise<string> {
  if (logoCache) return logoCache;
  const buf = await readFile(LOGO_PATH);
  logoCache = `data:image/png;base64,${buf.toString("base64")}`;
  return logoCache;
}
