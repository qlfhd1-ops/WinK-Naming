import { ImageResponse } from "next/og";
import type { AppLang } from "@/lib/lang-config";
import { OG_COPY } from "@/app/og/og-copy";
import { OgImage } from "@/app/og/OgImage";
import { getFontsForLang, getLogoDataUri } from "@/app/og/og-fonts";

/**
 * 언어별 동적 OG 이미지 — /ko/opengraph-image, /en/opengraph-image …
 * 1200×630 PNG. 카카오톡·페이스북·X·슬랙 미리보기에 쓰인다.
 */
export const alt = "Wink Naming — Korean naming service";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export function generateStaticParams() {
  return Object.keys(OG_COPY).map((lang) => ({ lang }));
}

export default async function OpengraphImage({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  const key = (lang in OG_COPY ? lang : "en") as AppLang;

  const [fonts, logo] = await Promise.all([getFontsForLang(key), getLogoDataUri()]);

  return new ImageResponse(<OgImage lang={key} logo={logo} />, {
    ...size,
    fonts,
  });
}
