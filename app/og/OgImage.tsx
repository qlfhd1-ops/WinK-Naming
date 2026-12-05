import React from "react";
import type { AppLang } from "@/lib/lang-config";
import { OG_COPY, NAME_CARD } from "./og-copy";
import { fontFamilyForLang } from "./og-fonts";

/**
 * 언어별 OG 이미지 본문(1200×630).
 * — 밤하늘·한지 톤: 짙은 남색 바탕 + 금빛 광원 + 한지 카드.
 * — 카드에는 브랜드 로고와 대표 이름(도윤 · 道潤 · Do-yun)을 올린다.
 * — 아랍어(rtl)는 좌우를 뒤집어 오른쪽에서 읽히게 한다.
 */
const GOLD = "#e7bf58";
const STAR_DOTS = [
  { x: 946, y: 62, s: 4, o: 0.5 },
  { x: 1010, y: 128, s: 3, o: 0.35 },
  { x: 1108, y: 74, s: 3, o: 0.4 },
  { x: 74, y: 96, s: 3, o: 0.35 },
  { x: 138, y: 46, s: 4, o: 0.45 },
  { x: 210, y: 120, s: 3, o: 0.3 },
  { x: 1136, y: 520, s: 4, o: 0.35 },
  { x: 56, y: 540, s: 3, o: 0.28 },
  { x: 640, y: 44, s: 3, o: 0.3 },
];

export function OgImage({ lang, logo }: { lang: AppLang; logo: string }) {
  const copy = OG_COPY[lang];
  const rtl = Boolean(copy.rtl);
  const family = fontFamilyForLang(lang);
  const align = rtl ? "right" : "left";

  /**
   * Satori는 아랍어 어절 순서를 뒤집지 않고 논리 순서 그대로 왼쪽부터 그린다.
   * 어절을 나눠 row-reverse 로 배치하면 오른쪽에서 왼쪽으로 읽히는 올바른 줄이 된다.
   */
  const Line = ({
    text,
    style,
  }: {
    text: string;
    style?: React.CSSProperties;
  }) => {
    if (!rtl) return <div style={{ display: "flex", ...style }}>{text}</div>;
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "row-reverse",
          justifyContent: "flex-start",
          gap: "0.26em",
          ...style,
        }}
      >
        {text
          .split(" ")
          .filter(Boolean)
          .map((word, i) => (
            <div key={i} style={{ display: "flex" }}>
              {word}
            </div>
          ))}
      </div>
    );
  };

  return (
    <div
      style={{
        width: "1200px",
        height: "630px",
        display: "flex",
        position: "relative",
        overflow: "hidden",
        backgroundColor: "#060f22",
        backgroundImage:
          "radial-gradient(760px 520px at 88% -8%, rgba(231,191,88,0.22), rgba(231,191,88,0) 62%)," +
          "radial-gradient(820px 560px at -6% 108%, rgba(110,147,255,0.20), rgba(110,147,255,0) 62%)," +
          "linear-gradient(152deg, #081226 0%, #0a1730 46%, #050b1a 100%)",
        fontFamily: family,
        color: "#f8fbff",
      }}
    >
      {/* 별가루 */}
      {STAR_DOTS.map((dot, i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            left: `${dot.x}px`,
            top: `${dot.y}px`,
            width: `${dot.s}px`,
            height: `${dot.s}px`,
            borderRadius: "50%",
            backgroundColor: `rgba(226,236,255,${dot.o})`,
          }}
        />
      ))}

      {/* 금빛 테두리 */}
      <div
        style={{
          position: "absolute",
          top: "20px",
          left: "20px",
          width: "1160px",
          height: "590px",
          border: "1px solid rgba(231,191,88,0.26)",
          borderRadius: "28px",
        }}
      />

      <div
        style={{
          position: "relative",
          width: "1200px",
          height: "630px",
          display: "flex",
          flexDirection: rtl ? "row-reverse" : "row",
          justifyContent: "space-between",
          alignItems: "stretch",
          direction: rtl ? "rtl" : "ltr",
          padding: "54px 62px",
        }}
      >
        {/* ── 문구 영역 ── */}
        <div
          style={{
            width: "620px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            alignItems: rtl ? "flex-end" : "flex-start",
            paddingTop: "6px",
            paddingBottom: "4px",
          }}
        >
          {/* 언어 표기 */}
          <div
            style={{
              display: "flex",
              flexDirection: rtl ? "row-reverse" : "row",
              alignItems: "center",
              gap: "10px",
              height: "42px",
              padding: "0 20px",
              borderRadius: "999px",
              border: "1px solid rgba(231,191,88,0.42)",
              backgroundColor: "rgba(231,191,88,0.10)",
            }}
          >
            <div
              style={{
                width: "7px",
                height: "7px",
                borderRadius: "50%",
                backgroundColor: GOLD,
              }}
            />
            <Line text={copy.chip} style={{ fontSize: "20px", color: "#f0d692", letterSpacing: "0.5px" }} />
          </div>

          {/* 메인 문구 */}
          <div style={{ display: "flex", flexDirection: "column", alignItems: rtl ? "flex-end" : "flex-start" }}>
            <div
              style={{
                width: "46px",
                height: "3px",
                borderRadius: "2px",
                backgroundColor: GOLD,
                marginBottom: "20px",
              }}
            />
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                textAlign: align,
                fontSize: `${copy.headlineSize}px`,
                fontWeight: 700,
                lineHeight: 1.18,
                color: "#f9fbff",
                letterSpacing: rtl ? "0px" : "-0.5px",
              }}
            >
              <Line text={copy.headline[0]} />
              <Line text={copy.headline[1]} />
            </div>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                marginTop: "22px",
                maxWidth: "580px",
                textAlign: align,
                fontSize: "22px",
                lineHeight: 1.5,
                color: "rgba(198,213,242,0.82)",
                letterSpacing: rtl ? "0px" : "-0.2px",
              }}
            >
              {copy.desc.map((line, i) => (
                <Line key={i} text={line} />
              ))}
            </div>
          </div>

          {/* 주소 */}
          <div
            style={{
              display: "flex",
              flexDirection: rtl ? "row-reverse" : "row",
              alignItems: "center",
              gap: "12px",
            }}
          >
            <div style={{ width: "7px", height: "7px", borderRadius: "50%", backgroundColor: GOLD }} />
            <div style={{ display: "flex", direction: "ltr", fontSize: "21px", color: "rgba(222,232,250,0.92)", letterSpacing: "0.6px" }}>
              wink-naming.com
            </div>
          </div>
        </div>

        {/* ── 이름 카드 ── */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            alignItems: rtl ? "flex-start" : "flex-end",
            paddingRight: rtl ? "0px" : "6px",
            paddingLeft: rtl ? "6px" : "0px",
          }}
        >
          <div
            style={{
              width: "392px",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              padding: "24px 26px 26px",
              borderRadius: "30px",
              backgroundImage: "linear-gradient(158deg, #fdf8ec 0%, #f6ead3 52%, #efdfc0 100%)",
              border: "1px solid rgba(231,191,88,0.62)",
              boxShadow: "0 30px 70px rgba(0,0,0,0.48), 0 0 0 1px rgba(255,255,255,0.04)",
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logo} width={250} height={169} alt="" />
            <div
              style={{
                width: "64px",
                height: "2px",
                backgroundColor: "rgba(160,108,12,0.38)",
                margin: "6px 0 14px",
              }}
            />
            <div style={{ display: "flex", fontSize: "92px", fontWeight: 700, lineHeight: 1.02, color: "#14213c", letterSpacing: "2px" }}>
              {NAME_CARD.hangul}
            </div>
            <div style={{ display: "flex", marginTop: "6px", fontSize: "34px", color: "#6b5230", letterSpacing: "10px" }}>
              {NAME_CARD.hanja}
            </div>
            <div
              style={{
                display: "flex",
                marginTop: "10px",
                fontSize: "21px",
                letterSpacing: "7px",
                color: "#a06c0c",
              }}
            >
              {NAME_CARD.roman.toUpperCase()}
            </div>
            <div
              style={{
                display: "flex",
                marginTop: "18px",
                fontSize: "12px",
                letterSpacing: "2.2px",
                color: "#8d7a56",
              }}
            >
              <Line text={copy.labels.join(" · ")} style={{ textAlign: "center" }} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
