// supabase/functions/_shared/bot-i18n.ts
// Shared Multi-Language (i18n) Registry & Worker Bot Localization
// Supports 10 major global Telegram Bot languages with natural, professional fintech copy.

export type BotLang =
  | "en"
  | "so"
  | "ar"
  | "ru"
  | "es"
  | "pt"
  | "hi"
  | "id"
  | "tr"
  | "fr";

export interface BotLanguageMeta {
  code: BotLang;
  flag: string;
  nativeLabel: string;
  englishLabel: string;
}

export const SUPPORTED_BOT_LANGUAGES: readonly BotLanguageMeta[] = [
  { code: "en", flag: "🇺🇸", nativeLabel: "English", englishLabel: "English" },
  { code: "so", flag: "🇸🇴", nativeLabel: "Af-Soomaali", englishLabel: "Somali" },
  { code: "ar", flag: "🇸🇦", nativeLabel: "العربية", englishLabel: "Arabic" },
  { code: "ru", flag: "🇷🇺", nativeLabel: "Русский", englishLabel: "Russian" },
  { code: "es", flag: "🇪🇸", nativeLabel: "Español", englishLabel: "Spanish" },
  { code: "pt", flag: "🇧🇷", nativeLabel: "Português", englishLabel: "Portuguese" },
  { code: "hi", flag: "🇮🇳", nativeLabel: "हिन्दी", englishLabel: "Hindi" },
  { code: "id", flag: "🇮🇩", nativeLabel: "Bahasa Indonesia", englishLabel: "Indonesian" },
  { code: "tr", flag: "🇹🇷", nativeLabel: "Türkçe", englishLabel: "Turkish" },
  { code: "fr", flag: "🇫🇷", nativeLabel: "Français", englishLabel: "French" },
] as const;

const VALID_LANG_SET = new Set<string>(SUPPORTED_BOT_LANGUAGES.map((l) => l.code));

export function isSupportedBotLang(raw: unknown): raw is BotLang {
  return typeof raw === "string" && VALID_LANG_SET.has(raw.trim().toLowerCase());
}

/**
 * Resolves a Telegram BCP-47 language tag (e.g. "ru-RU", "pt-br", "in", "so")
 * or saved preference to one of the 10 supported BotLang codes, defaulting to "en".
 */
export function resolveBotLanguage(rawCode?: unknown): BotLang {
  if (typeof rawCode !== "string") return "en";
  const clean = rawCode.trim().toLowerCase();
  if (!clean) return "en";
  if (VALID_LANG_SET.has(clean)) return clean as BotLang;

  const base = clean.split(/[-_]/)[0];
  if (base === "in") return "id"; // Legacy Java/Android ISO code for Indonesian
  if (VALID_LANG_SET.has(base)) return base as BotLang;
  return "en";
}

export function getBotLanguageMeta(lang: BotLang): BotLanguageMeta {
  return SUPPORTED_BOT_LANGUAGES.find((l) => l.code === lang) || SUPPORTED_BOT_LANGUAGES[0];
}

export function buildLanguagePickerRows(
  callbackPrefix: string,
  currentLang: BotLang,
  suffix = ""
): Array<Array<{ text: string; callback_data: string }>> {
  const rows: Array<Array<{ text: string; callback_data: string }>> = [];
  for (let i = 0; i < SUPPORTED_BOT_LANGUAGES.length; i += 2) {
    const pair = [SUPPORTED_BOT_LANGUAGES[i], SUPPORTED_BOT_LANGUAGES[i + 1]].filter(Boolean);
    rows.push(
      pair.map((meta) => {
        const activeMark = meta.code === currentLang ? " ✅" : "";
        const data = suffix
          ? `${callbackPrefix}:${meta.code}:${suffix}`.slice(0, 64)
          : `${callbackPrefix}:${meta.code}`;
        return {
          text: `${meta.flag} ${meta.nativeLabel}${activeMark}`,
          callback_data: data,
        };
      })
    );
  }
  return rows;
}

export interface WorkerBotTexts {
  welcomeTitle: string;
  welcomeSubtitle: string;
  whatYouCanDo: string;
  featureTasks: string;
  featureCheckin: string;
  featureReferral: string;
  featureWithdraw: string;
  welcomeCta: string;
  btnStartApp: string;
  btnOfficialChannel: string;
  btnHelp: string;
  btnLanguage: string;
  joinTitle: string;
  joinBody: string;
  joinChannelLabel: string;
  joinStep1: string;
  joinStep2: string;
  btnJoinChannel: (channelHandle: string) => string;
  btnVerifyJoin: string;
  verifiedToast: string;
  notJoinedAlert: (channelHandle: string) => string;
  helpMessage: string;
  btnMessageSupport: string;
  langMenuTitle: string;
  langMenuBody: (currentNative: string) => string;
  langUpdatedToast: (nativeLabel: string) => string;
  btnBack: string;
}

export const WORKER_BOT_TEXTS: Record<BotLang, WorkerBotTexts> = {
  en: {
    welcomeTitle: "🌟 <b>Welcome to Payvora!</b> 🌟",
    welcomeSubtitle: "A trusted micro-task and rewards platform where you complete simple tasks, surveys, and partner offers for real crypto payouts.",
    whatYouCanDo: "<b>What you can do on Payvora:</b>",
    featureTasks: "✅ Complete daily micro-tasks &amp; verified high-paying offerwalls.",
    featureCheckin: "✅ Claim +10 Coins Daily Check-In every 24 hours.",
    featureReferral: "✅ Invite friends &amp; advertisers to earn lifetime commissions.",
    featureWithdraw: "✅ Withdraw directly to USDT (TRC20 / BEP20) or TRX.",
    welcomeCta: "👉 <b>Tap below to open the Payvora Mini App:</b>",
    btnStartApp: "🚀 Start Now (Open App)",
    btnOfficialChannel: "📢 Official Channel",
    btnHelp: "ℹ️ Help",
    btnLanguage: "🌐 Language",
    joinTitle: "🔒 <b>Channel Membership Required</b>",
    joinBody: "Welcome to <b>Payvora</b>! To protect the community and receive official updates, announcements, and payout proofs, please join our official Telegram channel first:",
    joinChannelLabel: "📢 Channel:",
    joinStep1: "1️⃣ Tap <b>Join Channel</b> below",
    joinStep2: "2️⃣ Return here and tap <b>I Joined — Verify</b>",
    btnJoinChannel: (ch) => `📢 Join ${ch}`,
    btnVerifyJoin: "✅ I Joined — Verify",
    verifiedToast: "✅ Membership verified! Welcome to Payvora.",
    notJoinedAlert: (ch) => `You haven't joined ${ch} yet. Please join the channel first, then tap Verify.`,
    helpMessage: "Need assistance with tasks, offerwalls, or withdrawals? Open Payvora Help & Support below to message our Admin team directly.",
    btnMessageSupport: "💬 Message Admin Support",
    langMenuTitle: "🌐 <b>Select Bot Language</b>",
    langMenuBody: (cur) => `Current language: <b>${cur}</b>\n\nChoose your preferred language below:`,
    langUpdatedToast: (lbl) => `✅ Language updated to ${lbl}`,
    btnBack: "⬅️ Back",
  },
  so: {
    welcomeTitle: "🌟 <b>Ku soo dhawoow Payvora!</b> 🌟",
    welcomeSubtitle: "Madal casri ah oo ammaan ah oo aad ku qaban karto hawlo fudud, sahanno, iyo dalabyo si aad u hesho abaalmarin lacageed oo dhab ah.",
    whatYouCanDo: "<b>Maxaad ka heli kartaa Payvora?</b>",
    featureTasks: "✅ Dhammaystir hawlo maalinle ah &amp; offerwalls lacag fiican leh.",
    featureCheckin: "✅ Qaado +10 Coins oo Daily Check-In ah 24-kii saacba mar.",
    featureReferral: "✅ Casuun asxaabta &amp; xayaysiiyeyaasha si aad u hesho komishan joogto ah.",
    featureWithdraw: "✅ Toos ugala bax USDT (TRC20 / BEP20) ama TRX.",
    welcomeCta: "👉 <b>Riix batoonka hoose si aad u furto App-ka:</b>",
    btnStartApp: "🚀 Bilow Hadda (Fur App-ka)",
    btnOfficialChannel: "📢 Kanaalka Rasmiga ah",
    btnHelp: "ℹ️ Caawimaad",
    btnLanguage: "🌐 Luqadda",
    joinTitle: "🔒 <b>Ku Biir Kanaalka Kahor Intaadan Bilaabin</b>",
    joinBody: "Ku soo dhawoow <b>Payvora</b>! Si loo ilaaliyo amniga bulshada isla markaana aad u hesho ogeysiisyada iyo caddaymaha lacag-bixinta, fadlan marka hore ku biir kanaalkeenna rasmiga ah:",
    joinChannelLabel: "📢 Kanaalka:",
    joinStep1: "1️⃣ Hoosta ka riix <b>Ku Biir Kanaalka</b>",
    joinStep2: "2️⃣ Soo noqo oo riix <b>Waan Ku Biiray — Xaqiiji</b>",
    btnJoinChannel: (ch) => `📢 Ku Biir ${ch}`,
    btnVerifyJoin: "✅ Waan Ku Biiray — Xaqiiji",
    verifiedToast: "✅ Waa la xaqiijiyay! Ku soo dhawoow Payvora.",
    notJoinedAlert: (ch) => `Weli kuma aadan biirin ${ch}. Fadlan marka hore ku biir, kadibna riix Xaqiiji.`,
    helpMessage: "Ma u baahan tahay caawimaad ku saabsan hawlaha, offerwalls-ka, ama lacag-labixidda? Hoosta ka fur Payvora Help & Support si aad fariin gaar ah ugu dirto kooxda Admin-ka.",
    btnMessageSupport: "💬 La Xiriir Taageerada Admin",
    langMenuTitle: "🌐 <b>Dooro Luqadda Bot-ka</b>",
    langMenuBody: (cur) => `Luqadda hadda: <b>${cur}</b>\n\nHoosta ka dooro luqadda aad rabto:`,
    langUpdatedToast: (lbl) => `✅ Luqadda waxaa loo beddelay ${lbl}`,
    btnBack: "⬅️ Dib u noqo",
  },
  ar: {
    welcomeTitle: "🌟 <b>مرحبًا بك في Payvora!</b> 🌟",
    welcomeSubtitle: "منصة موثوقة للمهام المصغّرة والمكافآت، حيث يمكنك إنجاز المهام البسيطة والاستطلاعات والعروض لتحقيق أرباح حقيقية.",
    whatYouCanDo: "<b>ماذا يمكنك أن تفعل في Payvora؟</b>",
    featureTasks: "✅ أنجز المهام اليومية وعروض الشركاء عالية العائد.",
    featureCheckin: "✅ احصل على +10 عملات مكافأة تسجيل الدخول كل 24 ساعة.",
    featureReferral: "✅ ادعُ أصدقاءك والمعلنين واربح عمولات مستمرة مدى الحياة.",
    featureWithdraw: "✅ اسحب أرباحك مباشرة عبر USDT (TRC20 / BEP20) أو TRX.",
    welcomeCta: "👉 <b>اضغط على الزر أدناه لفتح التطبيق:</b>",
    btnStartApp: "🚀 ابدأ الآن (فتح التطبيق)",
    btnOfficialChannel: "📢 القناة الرسمية",
    btnHelp: "ℹ️ المساعدة",
    btnLanguage: "🌐 اللغة",
    joinTitle: "🔒 <b>الانضمام للقناة مطلوب قبل البدء</b>",
    joinBody: "مرحبًا بك في <b>Payvora</b>! لحماية المجتمع ومتابعة التحديثات الرسمية وإثباتات السحب، يُرجى الانضمام إلى قناتنا الرسمية على تيليجرام أولاً:",
    joinChannelLabel: "📢 القناة:",
    joinStep1: "1️⃣ اضغط على <b>انضم للقناة</b> أدناه",
    joinStep2: "2️⃣ عُد هنا واضغط على <b>انضممت — تحقق</b>",
    btnJoinChannel: (ch) => `📢 انضم إلى ${ch}`,
    btnVerifyJoin: "✅ انضممت — تحقق",
    verifiedToast: "✅ تم التحقق من الاشتراك! مرحبًا بك في Payvora.",
    notJoinedAlert: (ch) => `لم تنضم إلى ${ch} بعد. يُرجى الانضمام أولاً ثم الضغط على تحقق.`,
    helpMessage: "هل تحتاج إلى مساعدة في المهام أو العروض أو السحب؟ افتح مركز الدعم أدناه للتواصل مباشرة مع فريق الإدارة.",
    btnMessageSupport: "💬 مراسلة الدعم الفني",
    langMenuTitle: "🌐 <b>اختر لغة البوت</b>",
    langMenuBody: (cur) => `اللغة الحالية: <b>${cur}</b>\n\nاختر لغتك المفضلة أدناه:`,
    langUpdatedToast: (lbl) => `✅ تم تغيير اللغة إلى ${lbl}`,
    btnBack: "⬅️ رجوع",
  },
  ru: {
    welcomeTitle: "🌟 <b>Добро пожаловать в Payvora!</b> 🌟",
    welcomeSubtitle: "Надёжная платформа микрозадач и вознаграждений: выполняйте простые задания, опросы и офферы за реальные выплаты в криптовалюте.",
    whatYouCanDo: "<b>Возможности Payvora:</b>",
    featureTasks: "✅ Ежедневные микрозадачи и высокооплачиваемые офферволы.",
    featureCheckin: "✅ Ежедневный бонус +10 Coins каждые 24 часа.",
    featureReferral: "✅ Приглашайте друзей и рекламодателей и получайте постоянную комиссию.",
    featureWithdraw: "✅ Быстрый вывод на USDT (TRC20 / BEP20) или TRX.",
    welcomeCta: "👉 <b>Нажмите кнопку ниже, чтобы запустить приложение:</b>",
    btnStartApp: "🚀 Начать (Открыть App)",
    btnOfficialChannel: "📢 Официальный канал",
    btnHelp: "ℹ️ Помощь",
    btnLanguage: "🌐 Язык",
    joinTitle: "🔒 <b>Требуется подписка на канал</b>",
    joinBody: "Добро пожаловать в <b>Payvora</b>! Для защиты сообщества и получения новостей, раздач и отчётов о выплатах сначала подпишитесь на наш официальный канал:",
    joinChannelLabel: "📢 Канал:",
    joinStep1: "1️⃣ Нажмите <b>Подписаться</b> ниже",
    joinStep2: "2️⃣ Вернитесь и нажмите <b>Я подписался — Проверить</b>",
    btnJoinChannel: (ch) => `📢 Подписаться на ${ch}`,
    btnVerifyJoin: "✅ Я подписался — Проверить",
    verifiedToast: "✅ Подписка подтверждена! Добро пожаловать в Payvora.",
    notJoinedAlert: (ch) => `Вы ещё не подписались на ${ch}. Пожалуйста, вступите в канал и нажмите «Проверить».`,
    helpMessage: "Нужна помощь с заданиями, офферами или выводом средств? Откройте службу поддержки ниже, чтобы написать администраторам напрямую.",
    btnMessageSupport: "💬 Написать в поддержку",
    langMenuTitle: "🌐 <b>Выберите язык бота</b>",
    langMenuBody: (cur) => `Текущий язык: <b>${cur}</b>\n\nВыберите удобный язык ниже:`,
    langUpdatedToast: (lbl) => `✅ Язык переключён на ${lbl}`,
    btnBack: "⬅️ Назад",
  },
  es: {
    welcomeTitle: "🌟 <b>¡Bienvenido a Payvora!</b> 🌟",
    welcomeSubtitle: "Una plataforma confiable de microtareas y recompensas donde completas tareas sencillas, encuestas y ofertas por pagos reales en cripto.",
    whatYouCanDo: "<b>¿Qué puedes hacer en Payvora?</b>",
    featureTasks: "✅ Completa microtareas diarias y muros de ofertas bien remunerados.",
    featureCheckin: "✅ Reclama +10 Coins de Check-In diario cada 24 horas.",
    featureReferral: "✅ Invita amigos y anunciantes para ganar comisiones de por vida.",
    featureWithdraw: "✅ Retira directamente a USDT (TRC20 / BEP20) o TRX.",
    welcomeCta: "👉 <b>Toca el botón de abajo para abrir la App:</b>",
    btnStartApp: "🚀 Empezar Ahora (Abrir App)",
    btnOfficialChannel: "📢 Canal Oficial",
    btnHelp: "ℹ️ Ayuda",
    btnLanguage: "🌐 Idioma",
    joinTitle: "🔒 <b>Se Requiere Unirse al Canal</b>",
    joinBody: "¡Bienvenido a <b>Payvora</b>! Para proteger nuestra comunidad y recibir avisos oficiales y comprobantes de pago, únete primero a nuestro canal oficial de Telegram:",
    joinChannelLabel: "📢 Canal:",
    joinStep1: "1️⃣ Toca <b>Unirse al Canal</b> abajo",
    joinStep2: "2️⃣ Regresa y toca <b>Ya me uní — Verificar</b>",
    btnJoinChannel: (ch) => `📢 Unirse a ${ch}`,
    btnVerifyJoin: "✅ Ya me uní — Verificar",
    verifiedToast: "✅ ¡Membresía verificada! Bienvenido a Payvora.",
    notJoinedAlert: (ch) => `Aún no te has unido a ${ch}. Únete primero y luego pulsa Verificar.`,
    helpMessage: "¿Necesitas ayuda con tareas, ofertas o retiros? Abre Soporte de Payvora abajo para enviar un mensaje directo a nuestro equipo de administración.",
    btnMessageSupport: "💬 Contactar Soporte",
    langMenuTitle: "🌐 <b>Seleccionar Idioma del Bot</b>",
    langMenuBody: (cur) => `Idioma actual: <b>${cur}</b>\n\nElige tu idioma preferido abajo:`,
    langUpdatedToast: (lbl) => `✅ Idioma cambiado a ${lbl}`,
    btnBack: "⬅️ Volver",
  },
  pt: {
    welcomeTitle: "🌟 <b>Bem-vindo à Payvora!</b> 🌟",
    welcomeSubtitle: "Uma plataforma moderna de microtarefas e recompensas onde você realiza tarefas simples, pesquisas e ofertas para ganhar cripto de verdade.",
    whatYouCanDo: "<b>O que você pode fazer na Payvora:</b>",
    featureTasks: "✅ Conclua tarefas diárias e murais de ofertas bem pagos.",
    featureCheckin: "✅ Resgate +10 Coins de Check-In diário a cada 24 horas.",
    featureReferral: "✅ Convide amigos e anunciantes para ganhar comissões vitalícias.",
    featureWithdraw: "✅ Saque diretamente em USDT (TRC20 / BEP20) ou TRX.",
    welcomeCta: "👉 <b>Toque abaixo para abrir o aplicativo:</b>",
    btnStartApp: "🚀 Começar Agora (Abrir App)",
    btnOfficialChannel: "📢 Canal Oficial",
    btnHelp: "ℹ️ Ajuda",
    btnLanguage: "🌐 Idioma",
    joinTitle: "🔒 <b>Inscrição no Canal Obrigatória</b>",
    joinBody: "Bem-vindo à <b>Payvora</b>! Para proteger nossa comunidade e receber novidades oficiais e comprovantes de pagamento, entre primeiro no nosso canal oficial do Telegram:",
    joinChannelLabel: "📢 Canal:",
    joinStep1: "1️⃣ Toque em <b>Entrar no Canal</b> abaixo",
    joinStep2: "2️⃣ Volte e toque em <b>Já entrei — Verificar</b>",
    btnJoinChannel: (ch) => `📢 Entrar em ${ch}`,
    btnVerifyJoin: "✅ Já entrei — Verificar",
    verifiedToast: "✅ Verificação concluída! Bem-vindo à Payvora.",
    notJoinedAlert: (ch) => `Você ainda não entrou em ${ch}. Entre no canal primeiro e depois toque em Verificar.`,
    helpMessage: "Precisa de ajuda com tarefas, ofertas ou saques? Abra o Suporte Payvora abaixo para enviar uma mensagem privada à nossa equipe.",
    btnMessageSupport: "💬 Falar com o Suporte",
    langMenuTitle: "🌐 <b>Selecionar Idioma do Bot</b>",
    langMenuBody: (cur) => `Idioma atual: <b>${cur}</b>\n\nEscolha seu idioma preferido abaixo:`,
    langUpdatedToast: (lbl) => `✅ Idioma atualizado para ${lbl}`,
    btnBack: "⬅️ Voltar",
  },
  hi: {
    welcomeTitle: "🌟 <b>Payvora में आपका स्वागत है!</b> 🌟",
    welcomeSubtitle: "एक विश्वसनीय माइक्रो-टास्क और रिवॉर्ड प्लेटफ़ॉर्म जहाँ आप आसान कार्य, सर्वे और ऑफ़र पूरे करके वास्तविक क्रिप्टो कमाई कर सकते हैं।",
    whatYouCanDo: "<b>Payvora पर आप क्या कर सकते हैं:</b>",
    featureTasks: "✅ दैनिक माइक्रो-टास्क और उच्च-भुगतान वाले ऑफ़रवॉल पूरे करें।",
    featureCheckin: "✅ हर 24 घंटे में +10 Coins डेली चेक-इन क्लेम करें।",
    featureReferral: "✅ दोस्तों और विज्ञापनदाताओं को आमंत्रित करें और आजीवन कमीशन कमाएं।",
    featureWithdraw: "✅ सीधे USDT (TRC20 / BEP20) या TRX में निकासी करें।",
    welcomeCta: "👉 <b>ऐप खोलने के लिए नीचे दिए बटन पर टैप करें:</b>",
    btnStartApp: "🚀 अभी शुरू करें (ऐप खोलें)",
    btnOfficialChannel: "📢 आधिकारिक चैनल",
    btnHelp: "ℹ️ सहायता",
    btnLanguage: "🌐 भाषा",
    joinTitle: "🔒 <b>शुरू करने से पहले चैनल से जुड़ें</b>",
    joinBody: "<b>Payvora</b> में आपका स्वागत है! समुदाय की सुरक्षा और आधिकारिक अपडेट व पेआउट प्रूफ़ पाने के लिए कृपया पहले हमारे आधिकारिक Telegram चैनल से जुड़ें:",
    joinChannelLabel: "📢 चैनल:",
    joinStep1: "1️⃣ नीचे <b>चैनल से जुड़ें</b> पर टैप करें",
    joinStep2: "2️⃣ वापस आकर <b>मैं जुड़ गया — सत्यापित करें</b> पर टैप करें",
    btnJoinChannel: (ch) => `📢 ${ch} से जुड़ें`,
    btnVerifyJoin: "✅ मैं जुड़ गया — सत्यापित करें",
    verifiedToast: "✅ सदस्यता सत्यापित हो गई! Payvora में आपका स्वागत है।",
    notJoinedAlert: (ch) => `आप अभी ${ch} से नहीं जुड़े हैं। कृपया पहले जुड़ें, फिर सत्यापित करें पर टैप करें।`,
    helpMessage: "टास्क, ऑफ़रवॉल या निकासी से जुड़ी सहायता चाहिए? हमारी एडमिन टीम को सीधे संदेश भेजने के लिए नीचे Payvora सहायता केंद्र खोलें।",
    btnMessageSupport: "💬 एडमिन सहायता से संपर्क करें",
    langMenuTitle: "🌐 <b>बॉट की भाषा चुनें</b>",
    langMenuBody: (cur) => `वर्तमान भाषा: <b>${cur}</b>\n\nनीचे अपनी पसंदीदा भाषा चुनें:`,
    langUpdatedToast: (lbl) => `✅ भाषा ${lbl} में बदल दी गई है`,
    btnBack: "⬅️ वापस",
  },
  id: {
    welcomeTitle: "🌟 <b>Selamat Datang di Payvora!</b> 🌟",
    welcomeSubtitle: "Platform micro-task dan hadiah tepercaya tempat Anda menyelesaikan tugas mudah, survei, dan penawaran untuk memperoleh imbalan kripto nyata.",
    whatYouCanDo: "<b>Apa yang bisa Anda lakukan di Payvora?</b>",
    featureTasks: "✅ Selesaikan tugas harian &amp; offerwall berbayaran tinggi.",
    featureCheckin: "✅ Klaim +10 Coins Check-In Harian setiap 24 jam.",
    featureReferral: "✅ Undang teman &amp; pengiklan untuk meraih komisi seumur hidup.",
    featureWithdraw: "✅ Tarik saldo langsung ke USDT (TRC20 / BEP20) atau TRX.",
    welcomeCta: "👉 <b>Ketuk tombol di bawah untuk membuka Aplikasi:</b>",
    btnStartApp: "🚀 Mulai Sekarang (Buka App)",
    btnOfficialChannel: "📢 Saluran Resmi",
    btnHelp: "ℹ️ Bantuan",
    btnLanguage: "🌐 Bahasa",
    joinTitle: "🔒 <b>Wajib Bergabung ke Saluran Resmi</b>",
    joinBody: "Selamat datang di <b>Payvora</b>! Demi keamanan komunitas serta pembaruan resmi dan bukti pembayaran, silakan bergabung ke saluran Telegram resmi kami terlebih dahulu:",
    joinChannelLabel: "📢 Saluran:",
    joinStep1: "1️⃣ Ketuk <b>Gabung Saluran</b> di bawah",
    joinStep2: "2️⃣ Kembali ke sini lalu ketuk <b>Sudah Gabung — Verifikasi</b>",
    btnJoinChannel: (ch) => `📢 Gabung ${ch}`,
    btnVerifyJoin: "✅ Sudah Gabung — Verifikasi",
    verifiedToast: "✅ Keanggotaan terverifikasi! Selamat datang di Payvora.",
    notJoinedAlert: (ch) => `Anda belum bergabung ke ${ch}. Silakan bergabung terlebih dahulu lalu ketuk Verifikasi.`,
    helpMessage: "Butuh bantuan terkait tugas, offerwall, atau penarikan? Buka Pusat Bantuan Payvora di bawah untuk mengirim pesan langsung ke tim Admin kami.",
    btnMessageSupport: "💬 Hubungi Dukungan Admin",
    langMenuTitle: "🌐 <b>Pilih Bahasa Bot</b>",
    langMenuBody: (cur) => `Bahasa saat ini: <b>${cur}</b>\n\nPilih bahasa pilihan Anda di bawah ini:`,
    langUpdatedToast: (lbl) => `✅ Bahasa diubah ke ${lbl}`,
    btnBack: "⬅️ Kembali",
  },
  tr: {
    welcomeTitle: "🌟 <b>Payvora'ya Hoş Geldiniz!</b> 🌟",
    welcomeSubtitle: "Basit görevleri, anketleri ve teklifleri tamamlayarak gerçek kripto ödülleri kazanabileceğiniz güvenilir mikro görev platformu.",
    whatYouCanDo: "<b>Payvora'da Neler Yapabilirsiniz?</b>",
    featureTasks: "✅ Günlük mikro görevleri ve yüksek kazançlı teklif duvarlarını tamamlayın.",
    featureCheckin: "✅ Her 24 saatte bir +10 Coins Günlük Giriş ödülü alın.",
    featureReferral: "✅ Arkadaşlarınızı ve reklamverenleri davet ederek ömür boyu komisyon kazanın.",
    featureWithdraw: "✅ Doğrudan USDT (TRC20 / BEP20) veya TRX olarak çekim yapın.",
    welcomeCta: "👉 <b>Uygulamayı başlatmak için aşağıya dokunun:</b>",
    btnStartApp: "🚀 Hemen Başla (Uygulamayı Aç)",
    btnOfficialChannel: "📢 Resmi Kanal",
    btnHelp: "ℹ️ Yardım",
    btnLanguage: "🌐 Dil",
    joinTitle: "🔒 <b>Başlamadan Önce Kanala Katılım Gerekli</b>",
    joinBody: "<b>Payvora</b>'ya hoş geldiniz! Topluluğumuzu korumak, resmi duyuruları ve ödeme kanıtlarını görmek için lütfen önce resmi Telegram kanalımıza katılın:",
    joinChannelLabel: "📢 Kanal:",
    joinStep1: "1️⃣ Aşağıdaki <b>Kanala Katıl</b> butonuna dokunun",
    joinStep2: "2️⃣ Geri dönüp <b>Katıldım — Doğrula</b> butonuna dokunun",
    btnJoinChannel: (ch) => `📢 ${ch} Kanalına Katıl`,
    btnVerifyJoin: "✅ Katıldım — Doğrula",
    verifiedToast: "✅ Üyelik doğrulandı! Payvora'ya hoş geldiniz.",
    notJoinedAlert: (ch) => `Henüz ${ch} kanalına katılmadınız. Lütfen önce katılın, ardından Doğrula'ya dokunun.`,
    helpMessage: "Görevler, teklifler veya çekim işlemleri hakkında desteğe mi ihtiyacınız var? Yönetici ekibimize doğrudan mesaj göndermek için aşağıdaki Destek bölümünü açın.",
    btnMessageSupport: "💬 Yönetici Desteğine Yaz",
    langMenuTitle: "🌐 <b>Bot Dilini Seçin</b>",
    langMenuBody: (cur) => `Mevcut dil: <b>${cur}</b>\n\nAşağıdan tercih ettiğiniz dili seçin:`,
    langUpdatedToast: (lbl) => `✅ Dil ${lbl} olarak güncellendi`,
    btnBack: "⬅️ Geri",
  },
  fr: {
    welcomeTitle: "🌟 <b>Bienvenue sur Payvora !</b> 🌟",
    welcomeSubtitle: "Une plateforme fiable de microtâches et de récompenses où vous accomplissez des tâches simples, sondages et offres pour de vrais gains crypto.",
    whatYouCanDo: "<b>Ce que vous pouvez faire sur Payvora :</b>",
    featureTasks: "✅ Accomplissez des microtâches quotidiennes et des murs d'offres rémunérateurs.",
    featureCheckin: "✅ Réclamez +10 Coins de connexion quotidienne toutes les 24 heures.",
    featureReferral: "✅ Invitez vos amis et annonceurs pour toucher des commissions à vie.",
    featureWithdraw: "✅ Retirez directement en USDT (TRC20 / BEP20) ou TRX.",
    welcomeCta: "👉 <b>Appuyez ci-dessous pour lancer l'application :</b>",
    btnStartApp: "🚀 Commencer (Ouvrir l'App)",
    btnOfficialChannel: "📢 Chaîne Officielle",
    btnHelp: "ℹ️ Aide",
    btnLanguage: "🌐 Langue",
    joinTitle: "🔒 <b>Adhésion à la Chaîne Requise</b>",
    joinBody: "Bienvenue sur <b>Payvora</b> ! Pour protéger notre communauté et recevoir les annonces officielles et preuves de paiement, rejoignez d'abord notre chaîne Telegram officielle :",
    joinChannelLabel: "📢 Chaîne :",
    joinStep1: "1️⃣ Appuyez sur <b>Rejoindre la Chaîne</b> ci-dessous",
    joinStep2: "2️⃣ Revenez ici puis appuyez sur <b>J'ai rejoint — Vérifier</b>",
    btnJoinChannel: (ch) => `📢 Rejoindre ${ch}`,
    btnVerifyJoin: "✅ J'ai rejoint — Vérifier",
    verifiedToast: "✅ Adhésion vérifiée ! Bienvenue sur Payvora.",
    notJoinedAlert: (ch) => `Vous n'avez pas encore rejoint ${ch}. Rejoignez d'abord la chaîne, puis appuyez sur Vérifier.`,
    helpMessage: "Besoin d'aide avec les tâches, offres ou retraits ? Ouvrez le support Payvora ci-dessous pour contacter directement notre équipe d'administration.",
    btnMessageSupport: "💬 Contacter le Support",
    langMenuTitle: "🌐 <b>Choisir la Langue du Bot</b>",
    langMenuBody: (cur) => `Langue actuelle : <b>${cur}</b>\n\nChoisissez votre langue préférée ci-dessous :`,
    langUpdatedToast: (lbl) => `✅ Langue changée en ${lbl}`,
    btnBack: "⬅️ Retour",
  },
};
