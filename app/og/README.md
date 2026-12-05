# OG 이미지 (언어별 SNS 미리보기)

카카오톡·페이스북·X·슬랙 등에서 링크를 공유할 때 보이는 1200×630 이미지.

| 경로 | 용도 |
| --- | --- |
| `app/[lang]/opengraph-image.tsx` | 언어별 동적 이미지 — `/ko/opengraph-image`, `/en/opengraph-image` … (10개 언어) |
| `app/og/OgImage.tsx` | 이미지 레이아웃(밤하늘·한지 카드·이름 예시 `도윤 · 道潤 · Do-yun`) |
| `app/og/og-copy.ts` | 언어별 문구(헤드라인·설명·라벨) |
| `app/og/og-fonts.ts` | 언어에 맞는 폰트 묶음 로더 |
| `app/og/assets/fonts/` | 스크립트별 Noto Sans TTF(서브셋) |
| `public/og-image.png` | 루트(`/`)·공통 폴백용 정적 이미지(한국어 디자인과 동일) |

## 폰트

`next/og`(Satori)는 **WOFF2를 읽지 못하고**, 기본 폰트에는 한글·한자·아랍어·데바나가리·베트남어 성조가 없다.
그래서 Google Fonts에서 받은 TTF를 스크립트별로 두고, 언어별로 필요한 것만 넘긴다.

| 파일 | 스크립트 | 비고 |
| --- | --- | --- |
| `NotoSans-*.ttf` | 라틴·키릴·베트남어 | 원본 그대로(약 556KB) |
| `NotoSansKR-*.ttf` | 한국어(한글·한자) | 문구에 쓰인 글자만 서브셋 |
| `NotoSansJP-*.ttf` | 일본어(가나·한자) | 서브셋 |
| `NotoSansSC-*.ttf` | 중국어(간체·한자) | 서브셋 |
| `NotoSansKRName-*.ttf` | 이름 카드용 `도윤 道潤` | 모든 언어가 함께 씀 |
| `Cairo-*.ttf` | 아랍어 | Noto Sans Arabic은 GSUB 형식 미지원으로 Satori에서 오류가 나 Cairo를 쓴다 |
| `NotoSansDevanagari-*.ttf` | 힌디어 | 원본 그대로 |

폰트 파일은 `next.config.ts`의 `outputFileTracingIncludes`로 배포 번들에 포함된다.

### 문구를 바꿀 때

`app/og/og-copy.ts`의 문구에 새 글자가 생기면 서브셋 폰트에 그 글자가 없을 수 있다(□ 로 보임).
이때는 아래처럼 해당 스크립트 폰트를 다시 서브셋한다.

```bash
# 1) 원본 TTF 받기 (구형 User-Agent로 요청하면 woff2가 아닌 ttf URL이 온다)
curl -A "Mozilla/5.0 (Windows NT 6.1)" \
  "https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;700" | grep -o "https://[^)]*\.ttf"

# 2) og-copy.ts 의 한글·한자 글자만 모아 텍스트 파일로 만든 뒤 서브셋
pyftsubset NotoSansKR-Regular.ttf --text-file=chars.txt \
  --output-file=app/og/assets/fonts/NotoSansKR-Regular.ttf \
  --no-hinting --layout-features='*' --drop-tables+=DSIG
```

## 아랍어(RTL) 주의

Satori는 아랍어 글자를 잇는(형태 변형) 처리와 문장부호 위치는 맞추지만, **어절 순서는 뒤집지 않는다**(논리 순서대로 왼쪽부터 그림).
`OgImage.tsx`의 `Line` 컴포넌트가 RTL 문구의 어절을 뒤집어 한 줄로 그려 오른쪽부터 읽히게 한다.
아랍어 문구를 고칠 때도 이 경로를 그대로 쓰면 된다.
