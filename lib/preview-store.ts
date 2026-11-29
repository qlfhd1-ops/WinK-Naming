import type { BriefPayload } from "@/lib/naming-engine";

/**
 * 결과 미리보기 보관소
 *
 * 비로그인 방문자가 결과 화면에서 이름을 만든 뒤 이메일 로그인을 하면 페이지가
 * 한 번 다시 열린다. 매직링크가 메일 앱에서 새 탭으로 열리면 sessionStorage는
 * 그 탭에 없으므로, 방금 만든 이름과 입력 조건을 잃고 /api/naming 을 다시 호출해
 * OpenAI 비용을 두 번 쓰게 된다.
 *
 * 그래서 생성이 끝난 결과를 localStorage에 함께 보관해 두고, 결과 화면이 다시
 * 열렸을 때 sessionStorage에 입력 조건이 없으면 여기서 복원한다.
 * (같은 브라우저·같은 도메인에서만 읽히며, 24시간이 지난 기록은 쓰지 않는다.)
 */

const KEY = "winkNamingPreview";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export type SavedPreview<T> = {
  brief: BriefPayload;
  results: T[];
  briefId: string;
  leadBriefId: string;
  savedAt: number;
};

export function savePreview<T>(data: {
  brief: BriefPayload;
  results: T[];
  briefId?: string;
  leadBriefId?: string;
}): void {
  if (typeof window === "undefined") return;
  try {
    const payload: SavedPreview<T> = {
      brief: data.brief,
      results: data.results,
      briefId: data.briefId ?? "",
      leadBriefId: data.leadBriefId ?? "",
      savedAt: Date.now(),
    };
    window.localStorage.setItem(KEY, JSON.stringify(payload));
  } catch {
    /* 저장 공간이 없거나 막힌 브라우저 — 미리보기 복원만 포기한다. */
  }
}

export function loadPreview<T>(): SavedPreview<T> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedPreview<T>;
    if (!parsed?.brief || !Array.isArray(parsed.results) || parsed.results.length === 0) return null;
    if (!parsed.savedAt || Date.now() - parsed.savedAt > MAX_AGE_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearPreview(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
