/**
 * 한글 이름 → 한국식 로마자 표기 (국어의 로마자 표기법 근사, 이름 표기용)
 *
 * 모델이 `english` 필드에 원본 외국 이름(Liam)이나 한글(서준)을 그대로 넣는 경우를
 * 서버에서 바로잡기 위한 안전망이다. 완벽한 표기법 구현이 아니라 이름 표기에 쓰는 근사값.
 *   서준 → Seo-jun, 도윤 → Do-yun, 지안 → Ji-an, 하은 → Ha-eun, 이안 → I-an
 */

const INITIALS = [
  "g", "kk", "n", "d", "tt", "r", "m", "b", "pp", "s",
  "ss", "", "j", "jj", "ch", "k", "t", "p", "h",
];

const MEDIALS = [
  "a", "ae", "ya", "yae", "eo", "e", "yeo", "ye", "o",
  "wa", "wae", "oe", "yo", "u", "wo", "we", "wi", "yu", "eu", "ui", "i",
];

const FINALS = [
  "", "k", "k", "k", "n", "n", "n", "t", "l", "k", "m", "l", "l", "l",
  "p", "l", "m", "p", "p", "t", "t", "ng", "t", "t", "k", "t", "p", "t",
];

const HANGUL_RE = /[\uAC00-\uD7A3]/;

export function hasHangul(text: string): boolean {
  return HANGUL_RE.test(text);
}

function romanizeSyllable(ch: string): string {
  const code = ch.codePointAt(0) ?? 0;
  if (code < 0xac00 || code > 0xd7a3) return "";
  const i = code - 0xac00;
  const ini = Math.floor(i / 588);
  const med = Math.floor((i % 588) / 28);
  const fin = i % 28;
  const raw = INITIALS[ini] + MEDIALS[med] + FINALS[fin];
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

/** "서준" → "Seo-jun", "김 서준" → "Kim Seo-jun" (단어 사이는 공백 유지) */
export function romanizeHangulName(name: string): string {
  const words = name.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  return words
    .map((word) => {
      let out = "";
      let first = true;
      for (const ch of word) {
        const syl = romanizeSyllable(ch);
        if (syl) {
          // 이름 표기 관례: 첫 음절만 대문자, 이후 음절은 소문자 (Seo-jun, Do-yun)
          const piece = first ? syl : syl.toLowerCase();
          out += (out ? "-" : "") + piece;
          first = false;
        } else out += ch;
      }
      return out;
    })
    .join(" ");
}
