import type { BotLang } from "../i18n";

export type SupportTopicKey = "general" | "tasks" | "offers" | "withdrawal" | "account" | "bug";

export interface SupportBotCopy {
  botName: string;
  adminName: string;
  openAria: string;
  closeAria: string;
  allTicketsBtn: string;
  chatSubtitle: string;
  autoReplyMeta: string;
  justNow: string;
  typingLabel: string;
  composerPlaceholder: string;
  sendAria: string;
  minMessageHint: string;
  welcomeMessage: (firstName?: string) => string;
  encouragingReply: (reference: string, topic: SupportTopicKey) => string;
}

const COPY_BY_LANG: Record<BotLang, SupportBotCopy> = {
  so: {
    botName: "Payvora Support Bot",
    adminName: "Payvora Admin",
    openAria: "Fur chat-ka taageerada Payvora",
    closeAria: "Xidh chat-ka taageerada",
    allTicketsBtn: "Dhammaan",
    chatSubtitle: "Chat gaar ah · Jawaabuhu halkan ayay ku soo dhacayaan",
    autoReplyMeta: "Jawaab degdeg ah",
    justNow: "Hadda",
    typingLabel: "Payvora Support Bot ayaa qoraya...",
    composerPlaceholder: "Halkan ku qor fariintaada...",
    sendAria: "Dir fariinta",
    minMessageHint: "Fadlan qor ugu yaraan 5 xaraf si aan kuu caawinno.",
    welcomeMessage: (firstName) =>
      firstName
        ? `Ku soo dhawow ${firstName}! Waxaan ahay Payvora Support Bot. Si kalsooni leh noogu soo qor su'aal kasta ama caqabad aad la kulanto — kooxdeennu mar walba way ku garab taagan tahay.`
        : "Ku soo dhawow Payvora! Waxaan ahay Payvora Support Bot. Si kalsooni leh noogu soo qor su'aal kasta ama caqabad aad la kulanto — kooxdeennu mar walba way ku garab taagan tahay.",
    encouragingReply: (reference, topic) => {
      const topicNote: Record<SupportTopicKey, string> = {
        withdrawal: "Codsi kasta oo lacag-bixin ah si taxaddar iyo cadaalad ah ayaa loo hubiyaa.",
        tasks: "Dadaalkaaga task-yada waan qaddarinaa — kooxdu si dhakhso ah ayay u eegi doontaa.",
        offers: "Xogta offer-kaaga si ammaan ah ayaa loo diiwaangeliyey si looga xaqiijiyo.",
        account: "Amniga iyo raaxada akoonkaaga ayaa noogu muhiimsan.",
        bug: "Mahadsanid inaad noo soo sheegtay — taasi waxay naga caawisaa inaan Payvora sii wanaajinno.",
        general: "Waa ku faraxsanahay inaad nala soo xidhiidhay.",
      };
      return `Mahadsanid! Fariintaada si ammaan ah ayaan u helnay (Tixraac: ${reference}). ${topicNote[topic]} Sii wad shaqadaada wanaagsan — adigoo dulqaadanaya, kooxda Payvora ayaa si dhakhso ah jawaab buuxda halkan iyo Telegram kaaga soo diri doonta.`;
    },
  },
  en: {
    botName: "Payvora Support Bot",
    adminName: "Payvora Admin",
    openAria: "Open Payvora support chat",
    closeAria: "Close support chat",
    allTicketsBtn: "All tickets",
    chatSubtitle: "Private chat · Replies delivered here",
    autoReplyMeta: "Instant reply",
    justNow: "Just now",
    typingLabel: "Payvora Support Bot is writing...",
    composerPlaceholder: "Write your message...",
    sendAria: "Send message",
    minMessageHint: "Please write at least 5 characters so we can help you properly.",
    welcomeMessage: (firstName) =>
      firstName
        ? `Welcome ${firstName}! I am the Payvora Support Bot. Feel free to share any question or issue — our team is always here to support you.`
        : "Welcome to Payvora! I am the Payvora Support Bot. Feel free to share any question or issue — our team is always here to support you.",
    encouragingReply: (reference, topic) => {
      const topicNote: Record<SupportTopicKey, string> = {
        withdrawal: "Every payout request is reviewed carefully and fairly.",
        tasks: "We appreciate your effort on tasks — our team will check this closely.",
        offers: "Your offer details have been saved safely for verification.",
        account: "Your account safety and peace of mind come first.",
        bug: "Thank you for reporting this — your feedback helps make Payvora better for everyone.",
        general: "We are glad you reached out to us.",
      };
      return `Thank you! We safely received your message (Ref: ${reference}). ${topicNote[topic]} Keep up the great work — a Payvora team member will follow up with you right here and on Telegram shortly.`;
    },
  },
  ar: {
    botName: "Payvora Support Bot",
    adminName: "Payvora Admin",
    openAria: "افتح محادثة دعم Payvora",
    closeAria: "إغلاق المحادثة",
    allTicketsBtn: "كل التذاكر",
    chatSubtitle: "محادثة خاصة · ستصلك الردود هنا",
    autoReplyMeta: "رد فوري",
    justNow: "الآن",
    typingLabel: "Payvora Support Bot يكتب...",
    composerPlaceholder: "اكتب رسالتك هنا...",
    sendAria: "إرسال الرسالة",
    minMessageHint: "يرجى كتابة 5 أحرف على الأقل حتى نتمكن من مساعدتك.",
    welcomeMessage: (firstName) =>
      firstName
        ? `أهلاً بك ${firstName}! أنا Payvora Support Bot. يمكنك كتابة أي سؤال أو مشكلة بكل ثقة — فريقنا دائماً بجانبك.`
        : "أهلاً بك في Payvora! أنا Payvora Support Bot. يمكنك كتابة أي سؤال أو مشكلة بكل ثقة — فريقنا دائماً بجانبك.",
    encouragingReply: (reference) =>
      `شكراً لتواصلك! لقد استلمنا رسالتك بأمان (المرجع: ${reference}). نُقدّر وقتك ومجهودك معنا — سيقوم فريق Payvora بالرد عليك هنا وعبر تيليجرام قريباً جداً. استمر بالتقدم!`,
  },
  ru: {
    botName: "Payvora Support Bot",
    adminName: "Payvora Admin",
    openAria: "Открыть чат поддержки Payvora",
    closeAria: "Закрыть чат",
    allTicketsBtn: "Все тикеты",
    chatSubtitle: "Приватный чат · Ответы придут сюда",
    autoReplyMeta: "Автоответ",
    justNow: "Только что",
    typingLabel: "Payvora Support Bot печатает...",
    composerPlaceholder: "Напишите сообщение...",
    sendAria: "Отправить сообщение",
    minMessageHint: "Введите минимум 5 символов, чтобы мы могли помочь.",
    welcomeMessage: (firstName) =>
      firstName
        ? `Привет, ${firstName}! Я Payvora Support Bot. Напишите любой вопрос — наша команда всегда готова поддержать вас.`
        : "Добро пожаловать в Payvora! Я Payvora Support Bot. Напишите любой вопрос — наша команда всегда готова поддержать вас.",
    encouragingReply: (reference) =>
      `Спасибо! Мы бережно получили ваше сообщение (номер: ${reference}). Мы ценим ваше участие — специалист Payvora скоро ответит вам прямо здесь и в Telegram. Удачи!`,
  },
  es: {
    botName: "Payvora Support Bot",
    adminName: "Payvora Admin",
    openAria: "Abrir chat de soporte de Payvora",
    closeAria: "Cerrar chat",
    allTicketsBtn: "Mis tickets",
    chatSubtitle: "Chat privado · Respuestas aquí mismo",
    autoReplyMeta: "Respuesta instantánea",
    justNow: "Ahora mismo",
    typingLabel: "Payvora Support Bot está escribiendo...",
    composerPlaceholder: "Escribe tu mensaje...",
    sendAria: "Enviar mensaje",
    minMessageHint: "Escribe al menos 5 caracteres para poder ayudarte mejor.",
    welcomeMessage: (firstName) =>
      firstName
        ? `¡Hola ${firstName}! Soy Payvora Support Bot. Cuéntanos cualquier duda o problema — nuestro equipo siempre está contigo.`
        : "¡Bienvenido a Payvora! Soy Payvora Support Bot. Cuéntanos cualquier duda o problema — nuestro equipo siempre está contigo.",
    encouragingReply: (reference) =>
      `¡Gracias por escribirnos! Recibimos tu mensaje de forma segura (Ref: ${reference}). Valoramos mucho tu esfuerzo — un administrador de Payvora te responderá aquí y en Telegram muy pronto. ¡Sigue adelante!`,
  },
  pt: {
    botName: "Payvora Support Bot",
    adminName: "Payvora Admin",
    openAria: "Abrir chat de suporte Payvora",
    closeAria: "Fechar chat",
    allTicketsBtn: "Todos tickets",
    chatSubtitle: "Chat privado · Respostas aqui mesmo",
    autoReplyMeta: "Resposta imediata",
    justNow: "Agora",
    typingLabel: "Payvora Support Bot está escrevendo...",
    composerPlaceholder: "Escreva sua mensagem...",
    sendAria: "Enviar mensagem",
    minMessageHint: "Digite pelo menos 5 caracteres para podermos ajudar.",
    welcomeMessage: (firstName) =>
      firstName
        ? `Olá ${firstName}! Sou o Payvora Support Bot. Compartilhe qualquer dúvida — nossa equipe está sempre pronta para ajudar.`
        : "Bem-vindo ao Payvora! Sou o Payvora Support Bot. Compartilhe qualquer dúvida — nossa equipe está sempre pronta para ajudar.",
    encouragingReply: (reference) =>
      `Obrigado! Recebemos sua mensagem com segurança (Ref: ${reference}). Valorizamos seu esforço — nossa equipe responderá aqui e pelo Telegram em breve. Continue assim!`,
  },
  hi: {
    botName: "Payvora Support Bot",
    adminName: "Payvora Admin",
    openAria: "Payvora सहायता चैट खोलें",
    closeAria: "चैट बंद करें",
    allTicketsBtn: "सभी टिकट",
    chatSubtitle: "निजी चैट · जवाब यहीं मिलेंगे",
    autoReplyMeta: "तुरंत उत्तर",
    justNow: "अभी",
    typingLabel: "Payvora Support Bot लिख रहा है...",
    composerPlaceholder: "अपना संदेश लिखें...",
    sendAria: "संदेश भेजें",
    minMessageHint: "कृपया कम से कम 5 अक्षर लिखें ताकि हम आपकी मदद कर सकें।",
    welcomeMessage: (firstName) =>
      firstName
        ? `नमस्ते ${firstName}! मैं Payvora Support Bot हूँ। कोई भी सवाल या समस्या हो तो बेझिझक लिखें — हमारी टीम हमेशा आपके साथ है।`
        : "Payvora में स्वागत है! मैं Payvora Support Bot हूँ। कोई भी सवाल या समस्या हो तो बेझिझक लिखें — हमारी टीम हमेशा आपके साथ है।",
    encouragingReply: (reference) =>
      `धन्यवाद! आपका संदेश सुरक्षित रूप से मिल गया है (संदर्भ: ${reference})। हम आपकी मेहनत की सराहना करते हैं — Payvora टीम जल्द ही यहीं और Telegram पर उत्तर देगी।`,
  },
  id: {
    botName: "Payvora Support Bot",
    adminName: "Payvora Admin",
    openAria: "Buka chat dukungan Payvora",
    closeAria: "Tutup chat",
    allTicketsBtn: "Semua tiket",
    chatSubtitle: "Chat pribadi · Balasan muncul di sini",
    autoReplyMeta: "Balasan cepat",
    justNow: "Baru saja",
    typingLabel: "Payvora Support Bot sedang menulis...",
    composerPlaceholder: "Tulis pesan Anda...",
    sendAria: "Kirim pesan",
    minMessageHint: "Tulis minimal 5 karakter agar kami dapat membantu Anda.",
    welcomeMessage: (firstName) =>
      firstName
        ? `Halo ${firstName}! Saya Payvora Support Bot. Silakan sampaikan pertanyaan atau kendala Anda — tim kami selalu siap mendukung.`
        : "Selamat datang di Payvora! Saya Payvora Support Bot. Silakan sampaikan pertanyaan atau kendala Anda — tim kami selalu siap mendukung.",
    encouragingReply: (reference) =>
      `Terima kasih! Pesan Anda sudah kami terima dengan aman (Ref: ${reference}). Kami menghargai usaha Anda — tim Payvora akan segera membalas di sini dan lewat Telegram. Semangat terus!`,
  },
  tr: {
    botName: "Payvora Support Bot",
    adminName: "Payvora Admin",
    openAria: "Payvora destek sohbetini aç",
    closeAria: "Sohbeti kapat",
    allTicketsBtn: "Tüm talepler",
    chatSubtitle: "Özel sohbet · Yanıtlar burada görünür",
    autoReplyMeta: "Hızlı yanıt",
    justNow: "Az önce",
    typingLabel: "Payvora Support Bot yazıyor...",
    composerPlaceholder: "Mesajınızı yazın...",
    sendAria: "Mesajı gönder",
    minMessageHint: "Size yardımcı olabilmemiz için lütfen en az 5 karakter yazın.",
    welcomeMessage: (firstName) =>
      firstName
        ? `Merhaba ${firstName}! Ben Payvora Support Bot. Herhangi bir sorunuzu rahatça yazabilirsiniz — ekibimiz her zaman yanınızda.`
        : "Payvora'ya hoş geldiniz! Ben Payvora Support Bot. Herhangi bir sorunuzu rahatça yazabilirsiniz — ekibimiz her zaman yanınızda.",
    encouragingReply: (reference) =>
      `Teşekkürler! Mesajınız güvenle bize ulaştı (Ref: ${reference}). Emeğinize değer veriyoruz — Payvora ekibi en kısa sürede buradan ve Telegram üzerinden dönüş yapacaktır.`,
  },
  fr: {
    botName: "Payvora Support Bot",
    adminName: "Payvora Admin",
    openAria: "Ouvrir le chat support Payvora",
    closeAria: "Fermer le chat",
    allTicketsBtn: "Tous tickets",
    chatSubtitle: "Chat privé · Réponses ici même",
    autoReplyMeta: "Réponse instantanée",
    justNow: "À l'instant",
    typingLabel: "Payvora Support Bot écrit...",
    composerPlaceholder: "Écrivez votre message...",
    sendAria: "Envoyer le message",
    minMessageHint: "Veuillez écrire au moins 5 caractères pour que nous puissions vous aider.",
    welcomeMessage: (firstName) =>
      firstName
        ? `Bienvenue ${firstName} ! Je suis Payvora Support Bot. Partagez toute question ou souci — notre équipe est toujours là pour vous.`
        : "Bienvenue sur Payvora ! Je suis Payvora Support Bot. Partagez toute question ou souci — notre équipe est toujours là pour vous.",
    encouragingReply: (reference) =>
      `Merci ! Votre message a bien été reçu en toute sécurité (Réf : ${reference}). Nous apprécions votre engagement — l'équipe Payvora vous répondra ici et sur Telegram très bientôt.`,
  },
};

export function getSupportBotCopy(lang: BotLang): SupportBotCopy {
  return COPY_BY_LANG[lang] || COPY_BY_LANG.en;
}
