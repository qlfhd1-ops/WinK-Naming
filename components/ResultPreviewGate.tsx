"use client";

import { FormEvent, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/browser";
import type { AppLang } from "@/lib/lang-config";
import { getSessionToken, clearSessionToken } from "@/lib/session-token";

/**
 * 비로그인 방문자의 첫 이름 미리보기 + 이메일 잠금 해제 게이트
 *
 * - 첫 번째 추천 이름(한글 이름·로마자 발음·한 줄 요약)만 먼저 보여 준다.
 * - 나머지 후보·상세 풀이·발음·공유 카드·패키지는 잠금 카드로 가리고,
 *   이메일 인증(매직링크 또는 6자리 인증번호)을 마치면 부모(result 페이지)가
 *   로그인 상태 변화를 감지해 전체 결과를 그대로 펼쳐 준다.
 *   → 이 컴포넌트는 화면을 이동시키지 않는다. 그래서 방금 만든 결과가 사라지지 않는다.
 */

export type PreviewName = {
  name: string;
  english?: string;
  hanja?: string;
  meaning?: string;
};

type Props = {
  lang: AppLang;
  preview: PreviewName;
  lockedCount: number;
  emailDefault?: string;
  onGoDesign: () => void;
};

type Copy = {
  chip: string;
  title: string;
  sub: string;
  previewLabel: string;
  romanLabel: string;
  lockedTitle: string;
  lockedSub: string;
  feat1: string;
  feat2: string;
  feat3: string;
  feat4: string;
  feat5: string;
  emailLabel: string;
  emailPlaceholder: string;
  unlockBtn: string;
  sending: string;
  sentTitle: string;
  sentBody: string;
  codeLabel: string;
  codePlaceholder: string;
  verify: string;
  verifying: string;
  resend: string;
  rateLimited: string;
  invalidEmail: string;
  sendFailed: string;
  codeInvalid: string;
  privacy: string;
  goDesign: string;
  unlocked: string;
};

const COPY: Record<AppLang, Copy> = {
  ko: {
    chip: "첫 이름 미리보기",
    title: "이름이 완성되었어요",
    sub: "방금 설계한 첫 이름을 먼저 보여드려요. 이메일만 확인하면 3개 후보와 상세 풀이, 공유 카드까지 모두 열립니다.",
    previewLabel: "첫 번째 추천 이름",
    romanLabel: "로마자 발음",
    lockedTitle: "나머지 결과 잠금 해제",
    lockedSub: "이메일 확인 한 번이면 지금 만든 결과가 그대로 열려요. 이름을 다시 만들지 않습니다.",
    feat1: "추천 이름 후보 {n}개 더 보기",
    feat2: "한자 뜻·음운·사주 상세 풀이",
    feat3: "원어민 발음 듣기",
    feat4: "9:16 이름 카드 저장·이메일 발송",
    feat5: "도장·명패 패키지 주문",
    emailLabel: "이메일",
    emailPlaceholder: "you@example.com",
    unlockBtn: "이메일로 잠금 해제",
    sending: "보내는 중...",
    sentTitle: "메일을 보냈어요",
    sentBody: "메일의 로그인 링크를 눌러 주세요. 앱 안 브라우저라 링크가 열리지 않으면 아래에 인증번호를 입력하세요.",
    codeLabel: "인증번호로 잠금 해제",
    codePlaceholder: "인증번호 6자리",
    verify: "잠금 해제",
    verifying: "확인하는 중...",
    resend: "{n}초 후 다시 보내기",
    rateLimited: "요청이 너무 잦습니다. {n}초 후에 다시 시도해 주세요.",
    invalidEmail: "올바른 이메일 주소를 입력해 주세요.",
    sendFailed: "메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요.",
    codeInvalid: "인증번호가 올바르지 않거나 만료되었어요. 가장 최근 메일의 번호를 입력해 주세요.",
    privacy: "이메일은 로그인과 만든 이름 보관에만 사용합니다.",
    goDesign: "다시 설계하기",
    unlocked: "잠금이 해제되었습니다.",
  },
  en: {
    chip: "First name preview",
    title: "Your Korean name is ready",
    sub: "Here is the first name we designed for you. Confirm your email to open all three names, the full analysis and your share card.",
    previewLabel: "First recommendation",
    romanLabel: "Romanization",
    lockedTitle: "Unlock the rest",
    lockedSub: "One email check opens the results you just made — nothing is regenerated.",
    feat1: "{n} more name candidates",
    feat2: "Hanja meaning, phonetics and saju analysis",
    feat3: "Native pronunciation",
    feat4: "9:16 name card — save it or email it",
    feat5: "Stamp and nameplate packages",
    emailLabel: "Email",
    emailPlaceholder: "you@example.com",
    unlockBtn: "Unlock with email",
    sending: "Sending...",
    sentTitle: "Check your email",
    sentBody: "Tap the sign-in link in the email. If the link won't open in an in-app browser, enter the code below.",
    codeLabel: "Unlock with the code",
    codePlaceholder: "6-digit code",
    verify: "Unlock",
    verifying: "Checking...",
    resend: "Resend in {n}s",
    rateLimited: "Too many requests. Please try again in {n} seconds.",
    invalidEmail: "Please enter a valid email address.",
    sendFailed: "We couldn't send the email. Please try again in a moment.",
    codeInvalid: "That code is incorrect or has expired. Enter the code from your most recent email.",
    privacy: "We only use your email to sign you in and keep the names you create.",
    goDesign: "Design again",
    unlocked: "Unlocked.",
  },
  ja: {
    chip: "最初の名前プレビュー",
    title: "名前ができました",
    sub: "設計した最初の名前を先にお見せします。メールの確認だけで、3つの候補・詳しい解説・共有カードがすべて開きます。",
    previewLabel: "第一候補",
    romanLabel: "ローマ字表記",
    lockedTitle: "残りの結果を開く",
    lockedSub: "メールの確認は一度だけ。いま作った結果がそのまま開きます（作り直しません）。",
    feat1: "候補名をあと{n}つ見る",
    feat2: "漢字の意味・音韻・四柱の詳しい解説",
    feat3: "ネイティブの発音を聞く",
    feat4: "9:16 名前カードの保存・メール送信",
    feat5: "印鑑・表札パッケージの注文",
    emailLabel: "メールアドレス",
    emailPlaceholder: "you@example.com",
    unlockBtn: "メールで開く",
    sending: "送信中...",
    sentTitle: "メールを送りました",
    sentBody: "メールのログインリンクを押してください。アプリ内ブラウザでリンクが開かない場合は、下に認証コードを入力してください。",
    codeLabel: "認証コードで開く",
    codePlaceholder: "認証コード（6桁）",
    verify: "開く",
    verifying: "確認中...",
    resend: "{n}秒後に再送信",
    rateLimited: "リクエストが多すぎます。{n}秒後にもう一度お試しください。",
    invalidEmail: "有効なメールアドレスを入力してください。",
    sendFailed: "メールを送信できませんでした。しばらくしてからもう一度お試しください。",
    codeInvalid: "認証コードが正しくないか、期限切れです。最新のメールのコードを入力してください。",
    privacy: "メールアドレスはログインと作成した名前の保管にのみ使用します。",
    goDesign: "もう一度設計する",
    unlocked: "ロックを解除しました。",
  },
  zh: {
    chip: "首个名字预览",
    title: "名字已完成",
    sub: "先为您展示设计的第一个名字。只需确认邮箱，即可打开全部三个候选、详细解析和分享卡片。",
    previewLabel: "首选推荐",
    romanLabel: "罗马字发音",
    lockedTitle: "解锁其余结果",
    lockedSub: "确认一次邮箱即可打开刚生成的结果，不会重新生成。",
    feat1: "再看{n}个候选名字",
    feat2: "汉字含义、音韵、四柱详细解析",
    feat3: "聆听母语发音",
    feat4: "9:16 名字卡片保存与邮件发送",
    feat5: "印章·门牌套餐订购",
    emailLabel: "邮箱",
    emailPlaceholder: "you@example.com",
    unlockBtn: "用邮箱解锁",
    sending: "发送中...",
    sentTitle: "邮件已发送",
    sentBody: "请点击邮件中的登录链接。如果应用内浏览器无法打开链接，请在下方输入验证码。",
    codeLabel: "用验证码解锁",
    codePlaceholder: "6位验证码",
    verify: "解锁",
    verifying: "验证中...",
    resend: "{n}秒后可重新发送",
    rateLimited: "请求过于频繁，请在{n}秒后重试。",
    invalidEmail: "请输入有效的邮箱地址。",
    sendFailed: "邮件发送失败，请稍后再试。",
    codeInvalid: "验证码错误或已过期。请输入最新一封邮件中的验证码。",
    privacy: "邮箱仅用于登录和保存您生成的名字。",
    goDesign: "重新设计",
    unlocked: "已解锁。",
  },
  es: {
    chip: "Vista previa del primer nombre",
    title: "Tu nombre coreano está listo",
    sub: "Aquí tienes el primer nombre que diseñamos para ti. Confirma tu correo para abrir los tres nombres, el análisis completo y tu tarjeta para compartir.",
    previewLabel: "Primera recomendación",
    romanLabel: "Romanización",
    lockedTitle: "Desbloquea el resto",
    lockedSub: "Una confirmación de correo abre los resultados que acabas de crear, sin volver a generarlos.",
    feat1: "{n} candidatos más",
    feat2: "Significado hanja, fonética y análisis saju",
    feat3: "Pronunciación nativa",
    feat4: "Tarjeta 9:16 para guardar o enviar",
    feat5: "Paquetes de sello y placa",
    emailLabel: "Correo electrónico",
    emailPlaceholder: "you@example.com",
    unlockBtn: "Desbloquear con mi correo",
    sending: "Enviando...",
    sentTitle: "Revisa tu correo",
    sentBody: "Pulsa el enlace de acceso del correo. Si no se abre en el navegador integrado, introduce abajo el código.",
    codeLabel: "Desbloquear con el código",
    codePlaceholder: "Código de 6 dígitos",
    verify: "Desbloquear",
    verifying: "Comprobando...",
    resend: "Reenviar en {n}s",
    rateLimited: "Demasiadas solicitudes. Inténtalo de nuevo en {n} segundos.",
    invalidEmail: "Introduce una dirección de correo válida.",
    sendFailed: "No pudimos enviar el correo. Inténtalo de nuevo en un momento.",
    codeInvalid: "El código es incorrecto o ha caducado. Introduce el del correo más reciente.",
    privacy: "Solo usamos tu correo para iniciar sesión y guardar los nombres que creas.",
    goDesign: "Diseñar de nuevo",
    unlocked: "Desbloqueado.",
  },
  ru: {
    chip: "Превью первого имени",
    title: "Ваше корейское имя готово",
    sub: "Вот первое имя, которое мы для вас создали. Подтвердите почту, чтобы открыть все три имени, полный разбор и карточку для публикации.",
    previewLabel: "Первая рекомендация",
    romanLabel: "Романизация",
    lockedTitle: "Открыть остальное",
    lockedSub: "Одно подтверждение почты откроет уже созданные результаты — заново генерировать не нужно.",
    feat1: "Ещё {n} варианта имён",
    feat2: "Значение ханджа, фонетика и разбор саджу",
    feat3: "Произношение носителя",
    feat4: "Карточка 9:16 — сохранить или отправить",
    feat5: "Пакеты с печатью и табличкой",
    emailLabel: "Эл. почта",
    emailPlaceholder: "you@example.com",
    unlockBtn: "Открыть по почте",
    sending: "Отправляем...",
    sentTitle: "Проверьте почту",
    sentBody: "Нажмите ссылку для входа в письме. Если ссылка не открывается во встроенном браузере, введите код ниже.",
    codeLabel: "Открыть по коду",
    codePlaceholder: "Код из 6 цифр",
    verify: "Открыть",
    verifying: "Проверяем...",
    resend: "Отправить снова через {n} с",
    rateLimited: "Слишком много запросов. Повторите через {n} с.",
    invalidEmail: "Введите корректный адрес эл. почты.",
    sendFailed: "Не удалось отправить письмо. Попробуйте ещё раз чуть позже.",
    codeInvalid: "Код неверный или истёк. Введите код из последнего письма.",
    privacy: "Почта нужна только для входа и хранения созданных вами имён.",
    goDesign: "Создать заново",
    unlocked: "Открыто.",
  },
  fr: {
    chip: "Aperçu du premier prénom",
    title: "Votre prénom coréen est prêt",
    sub: "Voici le premier prénom que nous avons conçu pour vous. Confirmez votre e-mail pour ouvrir les trois prénoms, l'analyse complète et votre carte à partager.",
    previewLabel: "Première recommandation",
    romanLabel: "Romanisation",
    lockedTitle: "Débloquer la suite",
    lockedSub: "Une seule confirmation d'e-mail ouvre les résultats que vous venez d'obtenir, sans les régénérer.",
    feat1: "{n} autres prénoms candidats",
    feat2: "Sens hanja, phonétique et analyse saju",
    feat3: "Prononciation native",
    feat4: "Carte 9:16 à enregistrer ou envoyer",
    feat5: "Coffrets sceau et plaque",
    emailLabel: "E-mail",
    emailPlaceholder: "you@example.com",
    unlockBtn: "Débloquer avec mon e-mail",
    sending: "Envoi...",
    sentTitle: "Vérifiez votre e-mail",
    sentBody: "Appuyez sur le lien de connexion de l'e-mail. S'il ne s'ouvre pas dans le navigateur intégré, saisissez le code ci-dessous.",
    codeLabel: "Débloquer avec le code",
    codePlaceholder: "Code à 6 chiffres",
    verify: "Débloquer",
    verifying: "Vérification...",
    resend: "Renvoyer dans {n} s",
    rateLimited: "Trop de demandes. Réessayez dans {n} secondes.",
    invalidEmail: "Saisissez une adresse e-mail valide.",
    sendFailed: "L'e-mail n'a pas pu être envoyé. Réessayez dans un instant.",
    codeInvalid: "Code incorrect ou expiré. Saisissez celui du dernier e-mail reçu.",
    privacy: "Votre e-mail sert uniquement à la connexion et à la conservation des prénoms créés.",
    goDesign: "Concevoir à nouveau",
    unlocked: "Débloqué.",
  },
  ar: {
    chip: "معاينة الاسم الأول",
    title: "اسمك الكوري جاهز",
    sub: "هذا أول اسم صممناه لك. أكّد بريدك الإلكتروني لفتح الأسماء الثلاثة والتحليل الكامل وبطاقة المشاركة.",
    previewLabel: "التوصية الأولى",
    romanLabel: "الكتابة بالحروف اللاتينية",
    lockedTitle: "افتح بقية النتائج",
    lockedSub: "تأكيد واحد للبريد يفتح النتائج التي أنشأتها الآن دون إعادة إنشائها.",
    feat1: "{n} أسماء مرشحة أخرى",
    feat2: "معنى الهانجا والصوتيات وتحليل الساجو",
    feat3: "الاستماع إلى النطق الأصلي",
    feat4: "بطاقة 9:16 للحفظ أو الإرسال",
    feat5: "حزم الختم واللوحة",
    emailLabel: "البريد الإلكتروني",
    emailPlaceholder: "you@example.com",
    unlockBtn: "افتح بالبريد الإلكتروني",
    sending: "جارٍ الإرسال...",
    sentTitle: "تحقق من بريدك",
    sentBody: "اضغط رابط تسجيل الدخول في البريد. إذا لم يُفتح الرابط في المتصفح المدمج، أدخل الرمز أدناه.",
    codeLabel: "افتح بالرمز",
    codePlaceholder: "رمز من 6 أرقام",
    verify: "افتح",
    verifying: "جارٍ التحقق...",
    resend: "إعادة الإرسال بعد {n} ث",
    rateLimited: "طلبات كثيرة جدًا. حاول مرة أخرى بعد {n} ثانية.",
    invalidEmail: "يرجى إدخال بريد إلكتروني صالح.",
    sendFailed: "تعذّر إرسال البريد. حاول مرة أخرى بعد قليل.",
    codeInvalid: "الرمز غير صحيح أو منتهي الصلاحية. أدخل الرمز من أحدث رسالة.",
    privacy: "نستخدم بريدك لتسجيل الدخول وحفظ الأسماء التي تنشئها فقط.",
    goDesign: "التصميم من جديد",
    unlocked: "تم الفتح.",
  },
  hi: {
    chip: "पहले नाम का पूर्वावलोकन",
    title: "आपका कोरियाई नाम तैयार है",
    sub: "यह पहला नाम है जो हमने आपके लिए बनाया है। तीनों नाम, पूरा विश्लेषण और शेयर कार्ड खोलने के लिए अपना ईमेल पुष्टि करें।",
    previewLabel: "पहली सिफ़ारिश",
    romanLabel: "रोमन लिपि",
    lockedTitle: "बाकी परिणाम खोलें",
    lockedSub: "एक बार ईमेल पुष्टि से अभी बनाए नतीजे खुल जाते हैं — दोबारा नहीं बनाए जाएँगे।",
    feat1: "{n} और नाम विकल्प",
    feat2: "हांजा अर्थ, ध्वन्यात्मकता और साजू विश्लेषण",
    feat3: "मूल उच्चारण सुनें",
    feat4: "9:16 नेम कार्ड सहेजें या ईमेल करें",
    feat5: "स्टाम्प और नेमप्लेट पैकेज",
    emailLabel: "ईमेल",
    emailPlaceholder: "you@example.com",
    unlockBtn: "ईमेल से खोलें",
    sending: "भेज रहे हैं...",
    sentTitle: "अपना ईमेल देखें",
    sentBody: "ईमेल में दिए साइन-इन लिंक को दबाएँ। इन-ऐप ब्राउज़र में लिंक न खुले तो नीचे कोड दर्ज करें।",
    codeLabel: "कोड से खोलें",
    codePlaceholder: "6 अंकों का कोड",
    verify: "खोलें",
    verifying: "जाँच रहे हैं...",
    resend: "{n} सेकंड में दोबारा भेजें",
    rateLimited: "बहुत अधिक अनुरोध। कृपया {n} सेकंड बाद पुनः प्रयास करें।",
    invalidEmail: "कृपया मान्य ईमेल पता दर्ज करें।",
    sendFailed: "ईमेल नहीं भेजा जा सका। कृपया थोड़ी देर बाद पुनः प्रयास करें।",
    codeInvalid: "कोड गलत है या समाप्त हो गया है। सबसे नई ईमेल का कोड दर्ज करें।",
    privacy: "हम आपका ईमेल केवल साइन-इन और बनाए गए नाम सहेजने के लिए उपयोग करते हैं।",
    goDesign: "फिर से डिज़ाइन करें",
    unlocked: "खुल गया।",
  },
  vi: {
    chip: "Xem trước tên đầu tiên",
    title: "Tên Hàn Quốc của bạn đã sẵn sàng",
    sub: "Đây là cái tên đầu tiên tụi mình thiết kế cho bạn. Xác nhận email để mở cả ba tên, phần luận giải đầy đủ và thẻ chia sẻ.",
    previewLabel: "Gợi ý đầu tiên",
    romanLabel: "Phiên âm Latinh",
    lockedTitle: "Mở khoá phần còn lại",
    lockedSub: "Chỉ một lần xác nhận email là mở ngay kết quả vừa tạo — không tạo lại từ đầu.",
    feat1: "Xem thêm {n} tên gợi ý",
    feat2: "Luận giải hanja, ngữ âm và saju",
    feat3: "Nghe phát âm bản xứ",
    feat4: "Lưu thẻ tên 9:16 hoặc gửi qua email",
    feat5: "Đặt gói con dấu và bảng tên",
    emailLabel: "Email",
    emailPlaceholder: "you@example.com",
    unlockBtn: "Mở khoá bằng email",
    sending: "Đang gửi...",
    sentTitle: "Kiểm tra email của bạn",
    sentBody: "Hãy nhấn vào liên kết đăng nhập trong email. Nếu liên kết không mở được trong trình duyệt của ứng dụng, hãy nhập mã bên dưới.",
    codeLabel: "Mở khoá bằng mã xác nhận",
    codePlaceholder: "Mã 6 chữ số",
    verify: "Mở khoá",
    verifying: "Đang kiểm tra...",
    resend: "Gửi lại sau {n} giây",
    rateLimited: "Bạn đã yêu cầu quá nhiều lần. Vui lòng thử lại sau {n} giây.",
    invalidEmail: "Vui lòng nhập địa chỉ email hợp lệ.",
    sendFailed: "Không gửi được email. Vui lòng thử lại sau một lúc.",
    codeInvalid: "Mã xác nhận không đúng hoặc đã hết hạn. Vui lòng nhập mã trong email mới nhất.",
    privacy: "Tụi mình chỉ dùng email để đăng nhập và lưu những tên bạn đã tạo.",
    goDesign: "Thiết kế lại",
    unlocked: "Đã mở khoá.",
  },
};

/** 결과 설명(meaning)에서 카드에 넣을 한 줄만 남긴다. */
function oneLine(text?: string): string {
  const raw = (text ?? "").replace(/\s+/g, " ").trim();
  if (!raw) return "";
  if (raw.length <= 150) return raw;
  const cut = raw.slice(0, 150);
  const ends = [". ", "。", "！", "？", "! ", "? "].map((sep) => cut.lastIndexOf(sep));
  const end = Math.max(...ends);
  const body = end > 40 ? cut.slice(0, end + 1) : cut;
  // 마침표·쉼표 뒤에 말줄임표가 붙어 "peace.…"처럼 보이지 않게 꼬리 문장부호를 정리한다.
  const trimmed = body.replace(/[\s.,;:·、，．]+$/u, "").replace(/[.。·]+$/u, "").trim();
  return `${trimmed || body.trim()}…`;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ResultPreviewGate({
  lang,
  preview,
  lockedCount,
  emailDefault = "",
  onGoDesign,
}: Props) {
  const ui = COPY[lang] ?? COPY.en;

  const [email, setEmail] = useState(emailDefault);
  const [phase, setPhase] = useState<"email" | "code">("email");
  const [codeSent, setCodeSent] = useState(true);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const summary = oneLine(preview.meaning);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    const value = email.trim();
    if (busy || cooldown > 0) return;
    if (!EMAIL_RE.test(value)) {
      setError(ui.invalidEmail);
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");

    try {
      // 같은 결과 화면으로 돌아오게 한다(입력 조건·결과는 preview-store에 남아 있다).
      const res = await fetch("/api/auth/magic-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: value, redirectTo: window.location.pathname, lang }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        codeSent?: boolean;
        retryAfter?: number;
      };

      if (!res.ok || !data.ok) {
        if (res.status === 429) {
          const wait = data.retryAfter && data.retryAfter > 0 ? data.retryAfter : 60;
          setCooldown(wait);
          setError(ui.rateLimited.replace("{n}", String(wait)));
        } else if (res.status === 400) {
          setError(ui.invalidEmail);
        } else {
          setError(ui.sendFailed);
        }
        return;
      }

      setPhase("code");
      setCodeSent(data.codeSent !== false);
      setCode("");
      setCooldown(60);
    } catch {
      setError(ui.sendFailed);
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (e: FormEvent) => {
    e.preventDefault();
    const token = code.replace(/\s+/g, "");
    if (busy) return;
    if (!/^\d{6,10}$/.test(token)) {
      setError(ui.codeInvalid);
      return;
    }

    setBusy(true);
    setError("");
    try {
      const supabase = createClient();
      const { data, error: verifyError } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token,
        type: "email",
      });
      if (verifyError || !data?.session) {
        setError(ui.codeInvalid);
        return;
      }

      // 로그인 전에 게스트로 저장해 둔 이름/주문을 지금 계정에 연결한다.
      try {
        const sessionToken = getSessionToken();
        if (sessionToken) {
          await fetch("/api/auth/merge-session", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sessionToken, accessToken: data.session.access_token }),
          });
          clearSessionToken();
        }
      } catch {
        /* 병합 실패는 잠금 해제를 막지 않는다. */
      }

      setNotice(ui.unlocked);
      // 부모(result 페이지)가 로그인 상태 변화를 감지해 전체 결과 화면으로 바꿔 준다.
    } catch {
      setError(ui.codeInvalid);
    } finally {
      setBusy(false);
    }
  };

  const lockedRows = 2;

  return (
    <main className="wink-page">
      <div className="wink-container">
        <div className="wink-chip">{ui.chip}</div>
        <h1 className="wink-title">{ui.title}</h1>
        <p className="wink-sub">{ui.sub}</p>

        {/* 첫 번째 추천 이름 미리보기 */}
        <section className="wink-top-pick" style={{ marginTop: 26 }}>
          <div className="wink-top-pick-label">{ui.previewLabel}</div>
          <div className="wink-top-pick-name">{preview.name}</div>
          {preview.english && preview.english.trim() && preview.english.trim() !== preview.name && (
            <div className="wink-result-text" style={{ marginTop: 8 }}>
              {ui.romanLabel}: <strong style={{ color: "var(--text-main)" }}>{preview.english}</strong>
            </div>
          )}
          {preview.hanja && preview.hanja.trim() && (
            <div className="wink-result-text" style={{ marginTop: 4, letterSpacing: "0.08em" }}>
              {preview.hanja}
            </div>
          )}
          {summary && <div className="wink-top-pick-desc">{summary}</div>}
        </section>

        {/* 잠금 해제 게이트 */}
        <section className="wink-panel" style={{ marginTop: 20 }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 14, marginBottom: 16 }}>
            <div aria-hidden style={{ fontSize: 26, lineHeight: 1 }}>🔒</div>
            <div>
              <div className="wink-section-title" style={{ fontSize: "clamp(20px, 2.6vw, 26px)" }}>
                {ui.lockedTitle}
              </div>
              <div className="wink-result-text" style={{ marginTop: 6 }}>{ui.lockedSub}</div>
            </div>
          </div>

          {/* 잠긴 결과 스켈레톤 */}
          <div aria-hidden style={{ display: "grid", gap: 8, marginBottom: 20 }}>
            {Array.from({ length: lockedRows }).map((_, idx) => (
              <div
                key={idx}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "14px 16px",
                  borderRadius: 14,
                  border: "1px solid var(--line-soft)",
                  background: "var(--bg-panel-soft)",
                }}
              >
                <span
                  style={{
                    fontSize: 20,
                    fontWeight: 800,
                    color: "var(--text-dim)",
                    filter: "blur(5px)",
                    userSelect: "none",
                  }}
                >
                  ○○○
                </span>
                <span
                  style={{
                    flex: 1,
                    height: 10,
                    borderRadius: 6,
                    background: "var(--line-strong)",
                    filter: "blur(3px)",
                  }}
                />
                <span style={{ fontSize: 13, color: "var(--text-dim)" }}>🔒</span>
              </div>
            ))}
          </div>

          <ul
            style={{
              listStyle: "none",
              padding: 0,
              margin: "0 0 22px",
              display: "grid",
              gap: 8,
              fontSize: 14,
              lineHeight: 1.6,
              color: "var(--text-soft)",
            }}
          >
            {lockedCount > 0 && <li>· {ui.feat1.replace("{n}", String(lockedCount))}</li>}
            <li>· {ui.feat2}</li>
            <li>· {ui.feat3}</li>
            <li>· {ui.feat4}</li>
            <li>· {ui.feat5}</li>
          </ul>

          <form onSubmit={handleSend}>
            <label
              htmlFor="gate-email"
              style={{
                display: "block",
                fontSize: 13,
                fontWeight: 700,
                color: "var(--text-main)",
                marginBottom: 8,
              }}
            >
              {ui.emailLabel}
            </label>
            <input
              id="gate-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={ui.emailPlaceholder}
              autoComplete="email"
              dir="ltr"
              className="wink-input"
            />
            <p style={{ fontSize: 12, color: "var(--text-dim)", lineHeight: 1.6, margin: "8px 2px 0" }}>
              {ui.privacy}
            </p>

            {error && (
              <div role="alert" className="wink-error-banner" style={{ marginTop: 12, fontSize: 13 }}>
                {error}
              </div>
            )}

            {phase === "email" && (
              <button
                type="submit"
                className="wink-primary-btn"
                disabled={busy || cooldown > 0}
                style={{ marginTop: 16, width: "100%" }}
              >
                {busy
                  ? ui.sending
                  : cooldown > 0
                    ? ui.resend.replace("{n}", String(cooldown))
                    : ui.unlockBtn}
              </button>
            )}
          </form>

          {phase === "code" && (
            <div style={{ marginTop: 22, paddingTop: 20, borderTop: "1px solid var(--line-soft)" }}>
              <div className="wink-mini-title" style={{ color: "var(--gold-strong)" }}>{ui.sentTitle}</div>
              <p style={{ fontSize: 13, color: "var(--text-soft)", lineHeight: 1.7, margin: "8px 0 0" }}>
                {ui.sentBody}
              </p>

              {codeSent && (
                <form onSubmit={handleVerify} style={{ marginTop: 16 }}>
                  <label
                    htmlFor="gate-code"
                    style={{
                      display: "block",
                      fontSize: 13,
                      fontWeight: 700,
                      color: "var(--text-main)",
                      marginBottom: 8,
                    }}
                  >
                    {ui.codeLabel}
                  </label>
                  <input
                    id="gate-code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={10}
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, ""))}
                    placeholder={ui.codePlaceholder}
                    dir="ltr"
                    className="wink-input"
                    style={{ textAlign: "center", letterSpacing: "0.28em", fontSize: 20 }}
                  />
                  <button
                    type="submit"
                    className="wink-primary-btn"
                    disabled={busy || code.length < 6}
                    style={{ marginTop: 14, width: "100%" }}
                  >
                    {busy ? ui.verifying : ui.verify}
                  </button>
                </form>
              )}

              <button
                type="button"
                onClick={handleSend}
                disabled={busy || cooldown > 0}
                style={{
                  marginTop: 12,
                  background: "transparent",
                  border: "none",
                  padding: 0,
                  color: "var(--text-dim)",
                  fontSize: 12.5,
                  textDecoration: "underline",
                  cursor: busy || cooldown > 0 ? "not-allowed" : "pointer",
                }}
              >
                {cooldown > 0 ? ui.resend.replace("{n}", String(cooldown)) : ui.unlockBtn}
              </button>
            </div>
          )}

          {notice && (
            <div className="wink-success-banner" style={{ marginTop: 12, fontSize: 13 }}>
              {notice}
            </div>
          )}
        </section>

        <div className="wink-actions" style={{ marginTop: 18 }}>
          <button type="button" className="wink-secondary-btn" onClick={onGoDesign}>
            {ui.goDesign}
          </button>
        </div>
      </div>
    </main>
  );
}
