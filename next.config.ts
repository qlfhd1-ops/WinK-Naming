import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    // 프로젝트 루트를 실행 위치 기준으로 잡는다(맥 로컬 경로 하드코딩 제거).
    // 맥에서는 /Users/studio/yoonseul-naming, Vercel·CI에서는 배포 작업 디렉터리가 그대로 쓰인다.
    root: process.cwd(),
  },

  // ── 소스맵 비활성화 (코드 복제 방지) ──────────────────────────
  productionBrowserSourceMaps: false,

  // ── OG 이미지용 폰트·로고를 서버 번들에 포함 ────────────────────
  // app/og/og-fonts.ts 가 fs 로 읽는다. Vercel 서버리스 함수에는 자동 포함되지 않으므로 추적 대상에 넣는다.
  outputFileTracingIncludes: {
    "/**": ["./app/og/assets/**/*"],
  },

  // ── 불필요한 헤더 제거 ──────────────────────────────────────
  poweredByHeader: false,

  // ── 정적 이미지/오디오 캐시 ───────────────────────────────────
  // public/ 파일은 기본값이 재검증(max-age=0)이라 방문자마다 다시 내려받아 데이터 전송량(Vercel 100GB 한도)을 많이 쓴다.
  // 1일 캐시 + 7일 stale-while-revalidate 로 재방문 전송을 줄인다(파일 교체 시 최대 1일 내 반영).
  async headers() {
    const cache = [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }];
    return [
      { source: "/images/:path*", headers: cache },
      { source: "/audio/:path*", headers: cache },
    ];
  },
};

export default nextConfig;
