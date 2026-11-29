import type { Metadata } from "next";
import HomePage from "./_home/HomePage";

export const metadata: Metadata = {
  alternates: {
    canonical: "/",
  },
};

/**
 * 홈(/) — 언어는 ?lang= 쿼리 또는 저장된 선택/브라우저 언어로 정해진다.
 * 언어별 경로(/en, /ja …)는 app/[lang]/page.tsx 에서 같은 화면을 렌더링한다.
 */
export default function Page() {
  return <HomePage />;
}
