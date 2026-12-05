import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import HomePage from "@/app/_home/HomePage";
import { LANG_CONFIG, isSupportedLang } from "@/lib/lang-config";
import type { Lang } from "@/app/_home/lang";

// 언어별 홈 소개 문구 — 검색엔진·SNS 미리보기용(화면 문구는 app/_home/home-copy.ts).
const META: Record<Lang, { title: string; description: string }> = {
  ko: {
    title: "윙크 네이밍 — 한국식 작명 서비스",
    description:
      "외국인을 위한 한국 이름, 아이 이름, 개명, 활동명, 반려동물 이름을 음운·한자·오행으로 설계합니다. 첫 이름 무료.",
  },
  en: {
    title: "Wink Naming — Design Your Korean Name",
    description:
      "A Korean name designed for you — phonetics, hanja and ohaeng. Korean names for foreigners, baby names, renaming, stage names and pet names. First name free.",
  },
  ja: {
    title: "Wink Naming — 韓国名を設計する韓国式命名サービス",
    description:
      "外国人向けの韓国名、子どもの名前、改名、活動名、ペットの名前を音韻・漢字・五行で設計します。最初の名前は無料。",
  },
  zh: {
    title: "Wink Naming — 韩国式取名服务",
    description:
      "为外国人设计韩国名字，以及孩子名字、改名、艺名、宠物名字，兼顾音韵、汉字与五行。首个名字免费。",
  },
  es: {
    title: "Wink Naming — Diseña tu nombre coreano",
    description:
      "Nombres coreanos diseñados con fonética, hanja y ohaeng: para extranjeros, bebés, cambio de nombre, nombre artístico y mascotas. El primero es gratis.",
  },
  ru: {
    title: "Wink Naming — корейское имя на заказ",
    description:
      "Корейское имя с фонетикой, ханджа и пятью элементами: для иностранцев, детей, смены имени, сценического псевдонима и питомцев. Первое имя бесплатно.",
  },
  fr: {
    title: "Wink Naming — concevez votre prénom coréen",
    description:
      "Un prénom coréen conçu avec phonétique, hanja et ohaeng : pour étrangers, bébés, changement de nom, nom de scène et animaux. Le premier est offert.",
  },
  ar: {
    title: "Wink Naming — تصميم اسمك الكوري",
    description:
      "اسم كوري يُصمَّم بالصوتيات والهانجا والعناصر الخمسة: للأجانب والأطفال وتغيير الاسم والاسم الفني والحيوانات. الاسم الأول مجاني.",
  },
  hi: {
    title: "Wink Naming — अपना कोरियाई नाम डिज़ाइन करें",
    description:
      "ध्वन्यात्मकता, हांजा और पांच तत्वों के साथ कोरियाई नाम: विदेशियों, बच्चों, नाम परिवर्तन, स्टेज नाम और पालतू जानवरों के लिए। पहला नाम मुफ़्त।",
  },
  vi: {
    title: "Wink Naming — Thiết kế tên Hàn Quốc của bạn",
    description:
      "Tên Hàn Quốc được thiết kế theo ngữ âm, hanja và ngũ hành: cho người nước ngoài, em bé, đổi tên, nghệ danh và thú cưng. Tên đầu tiên miễn phí.",
  },
};

// Open Graph 로케일 표기(언어_지역)
const OG_LOCALE: Record<Lang, string> = {
  ko: "ko_KR", en: "en_US", ja: "ja_JP", zh: "zh_CN", es: "es_ES",
  ru: "ru_RU", fr: "fr_FR", ar: "ar_AR", hi: "hi_IN", vi: "vi_VN",
};

export function generateStaticParams() {
  return Object.keys(LANG_CONFIG).map((lang) => ({ lang }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string }>;
}): Promise<Metadata> {
  const { lang } = await params;
  if (!isSupportedLang(lang)) return {};

  const meta = META[lang as Lang];
  const languages = Object.fromEntries(
    Object.keys(LANG_CONFIG).map((code) => [code, `/${code}`])
  );

  return {
    // 루트 레이아웃의 "| 윙크 네이밍" 접미를 붙이지 않는다 — 비한국어 방문자에게 한글이 섞인 제목이 노출되지 않게.
    title: { absolute: meta.title },
    description: meta.description,
    alternates: {
      canonical: `/${lang}`,
      languages: { ...languages, "x-default": "/" },
    },
    openGraph: {
      type: "website",
      locale: OG_LOCALE[lang as Lang],
      url: `https://wink-naming.com/${lang}`,
      siteName: "Wink Naming",
      title: meta.title,
      description: meta.description,
      // 언어별 동적 OG 이미지(app/[lang]/opengraph-image.tsx) — 1200×630 PNG
      images: [
        {
          url: `/${lang}/opengraph-image`,
          width: 1200,
          height: 630,
          alt: meta.title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: meta.title,
      description: meta.description,
      images: [`/${lang}/opengraph-image`],
    },
  };
}

/**
 * 언어별 홈(/en, /ja, /zh, /es, /ru, /fr, /ar, /hi, /ko)
 * — 광고·릴스에서 바로 들어오는 주소. 같은 홈 화면을 해당 언어로 렌더링한다.
 * — 지원하지 않는 언어 코드(/de, /pt …)는 오류 화면 대신 영문 홈으로 보낸다.
 */
export default async function LangHomePage({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;

  if (!isSupportedLang(lang)) {
    if (/^[a-z]{2}(-[a-z]{2,4})?$/i.test(lang)) redirect("/?lang=en");
    notFound();
  }

  return <HomePage initialLang={lang as Lang} />;
}
