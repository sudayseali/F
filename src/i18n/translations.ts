import type { BotLang } from "./languages";

export interface AppTranslations {
  common: {
    back: string;
    cancel: string;
    ok: string;
    retry: string;
    refresh: string;
    loading: string;
    copy: string;
    copied: string;
    earned: string;
    completed: string;
    pending: string;
    reasonPrefix: string;
  };
  splash: {
    tagline: string;
    connectingTelegram: string;
    verifyingSession: string;
    syncingWallet: string;
    ready: string;
    slowNetwork: string;
    retryConnection: string;
    securedViaTelegram: string;
  };
  gates: {
    vpnTitle: string;
    vpnBody: string;
    authFailedTitle: string;
    openAppTitle: string;
    openAppBody: string;
    retryVerification: string;
    verifying: string;
    openInBot: (botUsername: string) => string;
    authRequired: string;
    restartFromBot: (err: string, botUsername: string) => string;
    joinChannelTitle: string;
    joinChannelBody: string;
    joinHandle: (handle: string) => string;
    step1Desc: string;
    verifyMembership: string;
    step2Desc: string;
    verifyingMembership: string;
    verifyContinue: string;
    verifiedFooter: string;
    notConfirmedErr: (handle: string) => string;
  };
  nav: {
    home: string;
    offers: string;
    tasks: string;
    wallet: string;
    profile: string;
    telegramMember: string;
    memberFallback: string;
    openInboxUnread: (count: number) => string;
    openInbox: string;
  };
  alerts: {
    title: string;
    unreadLabel: (count: number) => string;
    syncedWithBot: (bot: string) => string;
    inbox: string;
    preferences: string;
    markAllRead: string;
    loading: string;
    emptyTitle: string;
    emptyDesc: string;
    unreadTag: string;
    justNow: string;
    minsAgo: (m: number) => string;
    hoursAgo: (h: number) => string;
    catReferral: string;
    catTask: string;
    catOffer: string;
    catSystem: string;
    prefsInfo: (bot: string) => string;
    prefTgTitle: string;
    prefTgDesc: (bot: string) => string;
    prefRefTitle: string;
    prefRefDesc: string;
    prefTaskTitle: string;
    prefTaskDesc: string;
    prefOfferTitle: string;
    prefOfferDesc: string;
    openBotChat: (bot: string) => string;
  };
  dashboard: {
    maintenanceDefault: string;
    availableBalance: string;
    offers: string;
    tasks: string;
    withdraw: string;
    friends: string;
    dailyCheckIn: string;
    coinSingular: string;
    coinPlural: string;
    dailySubActive: (pts: string) => string;
    dailySubPaused: string;
    claim: string;
    claiming: string;
    claimed: string;
    paused: string;
    authReqTitle: string;
    authReqMsg: (bot: string) => string;
    dailySuccessTitle: string;
    dailySuccessMsg: (pts: string, unit: string) => string;
    dailyAlreadyMsg: string;
    sessionExpiredTitle: string;
    sessionExpiredMsg: (bot: string) => string;
    dailyErrMsg: string;
    partnerOfferwalls: string;
    viewPartners: string;
    surveysBadge: string;
    paidSurveys: string;
    paidSurveysDesc: string;
    openSurveyWalls: string;
    gamesAppsBadge: string;
    offerPartners: string;
    offerPartnersDesc: string;
    openOfferwalls: string;
    approvedTasks: string;
    pendingReview: string;
    inviteTitle: string;
    inviteBonus: (pct: number) => string;
    inviteFallback: string;
    inviteNow: string;
  };
  tasks: {
    tabs: Record<"All" | "Social" | "Reviews" | "Apps" | "Sign Up" | "Other", string>;
    searchPlaceholder: string;
    searchAria: string;
    clearSearch: string;
    heroTitleLine1: string;
    heroTitleLine2: string;
    heroSubtitle: string;
    viewTasks: string;
    taskStats: string;
    myCompleted: string;
    availableTasks: string;
    statCompleted: string;
    statEarned: string;
    statInReview: string;
    tabAvailable: (n: number) => string;
    tabPending: (n: number) => string;
    tabCompleted: (n: number) => string;
    tabDeclined: (n: number) => string;
    declinedAlertTitle: (n: number) => string;
    declinedAlertSub: string;
    loading: string;
    noMatch: string;
    resetFilters: string;
    allCaughtUp: string;
    allCaughtUpDesc: string;
    viewPendingBtn: (n: number) => string;
    resubmitDeclinedBtn: (n: number) => string;
    noActiveTasks: string;
    instant: string;
    autoPostbackLabel?: string;
    declinedResubmit: string;
    tapUploadProof: string;
    slotsLeft: (avail: number, total: number) => string;
    inReviewCount: (n: number) => string;
    awaitingReview: (n: number) => string;
    pendingAmount: (coins: string) => string;
    noPendingTitle: string;
    noPendingDesc: string;
    submittedOn: (date: string) => string;
    pendingReviewBadge: string;
    completedCountLabel: (n: number) => string;
    totalEarnedLabel: (coins: string) => string;
    noCompletedTitle: string;
    noCompletedDesc: string;
    approvedBadge: string;
    completedOn: (date: string) => string;
    declinedBadge: string;
    reviewedOn: (date: string) => string;
    tapFixResubmit: string;
    maxAttemptsReached: (max: number) => string;
    noLongerAccepting: string;
  };
  taskDetails: {
    backToTasks: string;
    loadingDetails: string;
    unavailableTitle: string;
    unavailableDesc: string;
    instantVerify: string;
    slotsLeft: (rem: number, max: number) => string;
    inReview: (n: number) => string;
    minSuffix: (m: number) => string;
    instructions: string;
    autoStep1: string;
    autoStep2: string;
    autoStep3: string;
    manualStep1: string;
    manualStep2: string;
    manualStep3: string;
    openChannelGroup: string;
    openTaskLink: string;
    verifiedCredited: string;
    proofSubmitted: string;
    autoCreditedDesc: (coins: string) => string;
    manualSubmittedDesc: string;
    completedEarned: (coins: string) => string;
    pendingReviewTitle: (coins: string) => string;
    submissionDeclined: string;
    submittedOnNote: (date: string, note?: string | null) => string;
    maxAttemptsDesc: (max: number) => string;
    noSlotsResubmitDesc: string;
    browseAvailable: string;
    slotsReservedMsg: (pending: number) => string;
    slotsFilledMsg: string;
    prevDeclined: string;
    attemptOf: (curr: number, max: number) => string;
    fixIssueHint: string;
    verifyingMembership: string;
    verifyAndClaim: (coins: string) => string;
    yourTgUsername: string;
    screenshotProof: string;
    tapSelectShot: string;
    fileFormatHint: string;
    submitting: string;
    resubmitBtn: string;
    submitBtn: string;
    errValidImage: string;
    errImageSize: string;
    errReopenTg: string;
    errInactive: string;
    errCannotResubmit: string;
    errEnterUsername: string;
    errAttachProof: string;
    errSubmitFailed: string;
    errVerifyFailed: string;
    optimizingProof: string;
    uploadingProof: string;
    verifyingProof: string;
    proofCommentLabel?: string;
    proofCommentOptional?: string;
    proofCommentPlaceholder?: string;
    proofScreenshotsLabel?: string;
    addMoreShot?: string;
    errMaxScreenshots?: string;
    cpaAutoBadge?: string;
    cpaStep1?: string;
    cpaStep2?: string;
    cpaStep3?: string;
    startTrackCpa?: (coins: string) => string;
    launchingCpa?: string;
    cpaTrackingActiveTitle?: string;
    cpaTrackingActiveDesc?: string;
    checkCpaStatusBtn?: string;
    checkingCpaStatus?: string;
    cpaNotConfirmedYet?: string;
    cpaCreditedTitle?: string;
  };
  offerwall: {
    earnMore: string;
    chooseOfferwall: string;
    chooseDesc: string;
    earnedLabel: (coins: string) => string;
    completedLabel: (n: number) => string;
    vpnDetectedTitle: string;
    vpnDetectedDesc: string;
    partnersTitle: string;
    activityTitle: string;
    partnersSub: string;
    activitySub: string;
    activityBtn: string;
    partnersBtn: string;
    showingCategory: (cat: string) => string;
    showAll: string;
    reportTitle: string;
    reportDesc: string;
    reportPlaceholder: string;
    submitting: string;
    submitReview: string;
    reloadTitle: string;
    openBrowserTitle: string;
    connectingTo: (name: string) => string;
    authReqMsg: (bot: string) => string;
    historyUnavailTitle: string;
    historyUnavailMsg: string;
    ticketSubmittedTitle: string;
    ticketSubmittedMsg: (bot: string) => string;
    couldNotSubmitTitle: string;
    tryAgainMsg: string;
    trustedPartner: string;
    comingSoon: string;
    openBtn: string;
    soonBtn: string;
    noMatchTitle: string;
    noPartnersTitle: string;
    noMatchDesc: string;
    noPartnersDesc: string;
    showAllPartners: string;
    noActivityTitle: string;
    noActivityDesc: string;
    partnerCompletions: string;
    offerProgress: string;
    rewardTickets: string;
    missingRewardBtn: string;
    replyPrefix: string;
    partnerFallbackDesc: string;
    partnerFallbackHighlight: string;
    partnerFallbackRegion: string;
    partnerCopy: Record<string, { description: string; highlight: string; region: string }>;
    statusLabels: Record<string, string>;
  };
  wallet: {
    payvoraBalance: string;
    suspended: string;
    verifiedPayout: string;
    withdrawFunds: string;
    historyTab: (n: number) => string;
    pausedTitle: string;
    maintDefault: string;
    pausedDefault: string;
    selectMethod: string;
    minBadge: (usd: string) => string;
    noMethods: string;
    stablecoin: string;
    methodDesc: Record<"usdt" | "usdt_bep20" | "trx", string>;
    amountLabel: string;
    maxBtn: string;
    addressLabels: Record<"usdt" | "usdt_bep20" | "trx", string>;
    processing: string;
    pausedBtn: string;
    requestPayout: string;
    txHistory: string;
    loadingHistory: string;
    noTxYet: string;
    advRefComm: string;
    advRefRev: string;
    showMore: (n: number) => string;
    securityNotice: (usd: string, coins: string) => string;
    errAddressEmpty: string;
    errTrc20: string;
    errBep20: string;
    authReqMsg: (bot: string) => string;
    selectMethodTitle: string;
    selectMethodMsg: string;
    minAmountTitle: string;
    minAmountMsg: (usd: string) => string;
    insuffTitle: string;
    insuffMsg: (usd: string) => string;
    invalidAddrTitle: string;
    wdSubmittedTitle: string;
    wdSubmittedMsg: (usd: string, method: string) => string;
    wdFailedTitle: string;
    wdFailedMsg: string;
    statusLabels: Record<string, string>;
  };
  referrals: {
    inviteTitle: string;
    inviteDesc: (workerPct: number) => string;
    invitePausedDesc: string;
    inviteFriendsBtn: string;
    copyLinkBtn: string;
    friendsInvited: string;
    offerwallCommission: string;
    myReferralsTitle: (n: number) => string;
    loadingReferrals: string;
    noReferralsYet: string;
    joinedDate: (date: string) => string;
    showMore: (n: number) => string;
    shareMessage: string;
    earnedFromFriend: string;
    accruingRemainder: (coins: string) => string;
    pendingAdvBonus: (coins: string) => string;
  };
  profile: {
    memberFallback: string;
    tgIdPrefix: string;
    notConnected: string;
    active: string;
    suspended: string;
    channelVerified: string;
    verificationPending: string;
    accountId: string;
    walletBalance: string;
    languageTitle: string;
    languageSubtitle: string;
    languageSyncedHint: (bot: string) => string;
    languageSavedMsg: (nativeLabel: string) => string;
    inviteTitle: string;
    inviteSubActive: (pct: number) => string;
    inviteSubPaused: string;
    wdHistoryTitle: string;
    wdHistorySub: string;
    communityTitle: string;
    communitySub: string;
    alertsTitle: string;
    alertsSub: (bot: string) => string;
    supportTitle: string;
    supportSub: string;
  };
  support: {
    title: string;
    subtitle: string;
    confidentialInbox: string;
    sentTitle: string;
    sentDesc: (bot: string) => string;
    reference: string;
    sendAnother: string;
    backToProfile: string;
    topic: string;
    topics: Record<"general" | "tasks" | "offers" | "withdrawal" | "account" | "bug", string>;
    subject: string;
    subjectPlaceholder: string;
    message: string;
    messagePlaceholder: string;
    sending: string;
    sendBtn: string;
    myTickets: string;
    loadingTickets: string;
    noTickets: string;
    adminReply: string;
    errSubjectMin: string;
    errMessageMin: string;
    errSendFailed: string;
    unableToSendTitle: string;
    statusLabels: Record<string, string>;
  };
  suspension: {
    titlePrefix: string;
    titleSuspendedHighlight: string;
    titleReviewPrefix: string;
    titleReviewHighlight: string;
    subtitleTemporary: string;
    subtitlePermanent: string;
    subtitleUnderReview: string;
    detailsHeading: string;
    reviewHeading: string;
    statusLabel: string;
    statusSuspended: string;
    statusPermanent: string;
    statusUnderReview: string;
    reasonLabel: string;
    typeLabel: string;
    typeTemporary: string;
    typePermanent: string;
    typeUnderReview: string;
    durationLabel: string;
    reviewDateLabel: string;
    untilPrefix: (date: string) => string;
    daysRemaining: (days: number) => string;
    lessThanDay: string;
    pendingReviewTiming: string;
    appealEligibilityLabel: string;
    appealEligibleValue: string;
    appealClosedValue: string;
    reviewStatusLabel: string;
    reviewStatusPending: string;
    reviewStatusSubmitted: string;
    reviewStatusInProgress: string;
    reviewStatusReplied: string;
    caseIdLabel: string;
    needHelpTitle: string;
    needHelpTemporary: string;
    needHelpPermanentAppeal: string;
    needHelpPermanentClosed: string;
    needHelpUnderReview: string;
    contactSupportBtn: string;
    viewDetailsBtn: string;
    securityFooter: string;
    supportSheetTitle: string;
    supportSheetSubtitle: (caseId: string) => string;
    appealDisabledTitle: string;
    appealDisabledDesc: string;
    appealSubjectDefault: (caseId: string) => string;
    subjectLabel: string;
    messageLabel: string;
    messagePlaceholder: string;
    sendAppealBtn: string;
    sendingAppeal: string;
    appealSubmittedTitle: string;
    appealSubmittedDesc: (ref: string) => string;
    yourRequests: string;
    noRequestsYet: string;
    adminReplyLabel: string;
    refreshStatusBtn: string;
    checkingStatus: string;
    statusStillRestricted: string;
    modalDetailsTitle: string;
    restrictedOnLabel: string;
    scheduledLiftLabel: string;
    moderationNoteLabel: string;
    defaultNote: string;
    restrictedFeaturesTitle: string;
    restrictedFeaturesDesc: string;
    closeBtn: string;
  };
}

const en: AppTranslations = {
  common: {
    back: "Back",
    cancel: "Cancel",
    ok: "OK",
    retry: "Retry",
    refresh: "Refresh",
    loading: "Loading...",
    copy: "Copy",
    copied: "Copied!",
    earned: "Earned",
    completed: "Completed",
    pending: "Pending",
    reasonPrefix: "Reason:",
  },
  splash: {
    tagline: "Earn · Play · Withdraw",
    connectingTelegram: "Connecting to Telegram",
    verifyingSession: "Verifying session",
    syncingWallet: "Syncing wallet",
    ready: "Ready",
    slowNetwork: "Connection is slow, still verifying...",
    retryConnection: "Retry connection",
    securedViaTelegram: "Secured via Telegram",
  },
  gates: {
    vpnTitle: "Security Restriction",
    vpnBody: "Access denied due to VPN or Proxy detection. Please turn off VPN and re-open.",
    authFailedTitle: "Authentication Failed",
    openAppTitle: "Payvora Telegram App",
    openAppBody: "Open this app from your official Telegram bot to securely connect your account.",
    retryVerification: "Retry Verification",
    verifying: "Verifying...",
    openInBot: (bot) => `Open in @${bot}`,
    authRequired: "Authentication Required",
    restartFromBot: (err, bot) => `${err}. Please restart from @${bot}.`,
    joinChannelTitle: "Join Official Channel",
    joinChannelBody: "To unlock your Payvora wallet, earn rewards, and receive payout updates, join our official Telegram community first.",
    joinHandle: (h) => `Join @${h}`,
    step1Desc: "Tap Join below, subscribe, then return here",
    verifyMembership: "Verify Membership",
    step2Desc: "Instant server check activates your account",
    verifyingMembership: "Verifying membership...",
    verifyContinue: "Verify & Continue",
    verifiedFooter: "Verified server-side via Telegram Bot API",
    notConfirmedErr: (h) => `Membership in @${h} is not confirmed yet. Tap Join @${h}, subscribe to the channel, then tap Verify & Continue.`,
  },
  nav: {
    home: "Home",
    offers: "Offers",
    tasks: "Tasks",
    wallet: "Wallet",
    profile: "Profile",
    telegramMember: "Telegram Member",
    memberFallback: "Payvora Member",
    openInboxUnread: (c) => `Open notifications inbox (${c} unread)`,
    openInbox: "Open notifications inbox",
  },
  alerts: {
    title: "Notifications",
    unreadLabel: (c) => `${c} unread ${c === 1 ? "alert" : "alerts"}`,
    syncedWithBot: (bot) => `Synced with @${bot}`,
    inbox: "Inbox",
    preferences: "Preferences",
    markAllRead: "Mark all read",
    loading: "Loading notifications...",
    emptyTitle: "No notifications yet",
    emptyDesc: "Task approvals, referral bonuses, withdrawal updates, and admin support replies will appear here.",
    unreadTag: "Unread",
    justNow: "Just now",
    minsAgo: (m) => `${m}m ago`,
    hoursAgo: (h) => `${h}h ago`,
    catReferral: "Referral",
    catTask: "Task",
    catOffer: "Offer",
    catSystem: "System",
    prefsInfo: (bot) => `Alerts are delivered inside this inbox and directly in your @${bot} Telegram chat.`,
    prefTgTitle: "Telegram Bot Chat Alerts",
    prefTgDesc: (bot) => `Receive all notifications directly inside @${bot} chat`,
    prefRefTitle: "Referral Alerts",
    prefRefDesc: "Bot chat alert when friends join or earn commission",
    prefTaskTitle: "Task Alerts",
    prefTaskDesc: "Bot chat alerts for new tasks, submissions & approvals",
    prefOfferTitle: "Offers & Survey Alerts",
    prefOfferDesc: "Bot chat alerts when offerwall & survey rewards credit",
    openBotChat: (bot) => `Open @${bot} Chat`,
  },
  dashboard: {
    maintenanceDefault: "Payvora is undergoing scheduled maintenance. Withdrawals are temporarily paused.",
    availableBalance: "Available Balance",
    offers: "Offers",
    tasks: "Tasks",
    withdraw: "Withdraw",
    friends: "Friends",
    dailyCheckIn: "Daily Check-In",
    coinSingular: "Coin",
    coinPlural: "Coins",
    dailySubActive: (pts) => `Claim +${pts} Coins every 24 hours`,
    dailySubPaused: "Daily check-in rewards are temporarily paused",
    claim: "Claim",
    claiming: "Claiming...",
    claimed: "Claimed",
    paused: "Paused",
    authReqTitle: "Authentication Required",
    authReqMsg: (bot) => `Please open Payvora via @${bot} to authenticate your session before claiming rewards.`,
    dailySuccessTitle: "Daily Reward Claimed!",
    dailySuccessMsg: (pts, unit) => `You have received +${pts} ${unit} credited directly to your Payvora wallet balance.`,
    dailyAlreadyMsg: "Daily reward already claimed today.",
    sessionExpiredTitle: "Session Expired",
    sessionExpiredMsg: (bot) => `Your Telegram session has expired or is invalid. Please restart the app from @${bot}.`,
    dailyErrMsg: "Could not claim daily reward right now. Please try again later.",
    partnerOfferwalls: "Partner Offerwalls",
    viewPartners: "View Partners",
    surveysBadge: "Surveys",
    paidSurveys: "Paid Surveys",
    paidSurveysDesc: "Answer partner surveys & earn",
    openSurveyWalls: "Open Survey Walls",
    gamesAppsBadge: "Games & Apps",
    offerPartners: "Offer Partners",
    offerPartnersDesc: "MyLead & partner game tasks",
    openOfferwalls: "Open Offerwalls",
    approvedTasks: "Approved Tasks",
    pendingReview: "Pending Review",
    inviteTitle: "Invite Friends & Earn",
    inviteBonus: (pct) => `Earn ${pct}% of Payvora's profit in Coins!`,
    inviteFallback: "Share your invite link and track referrals",
    inviteNow: "Invite Now",
  },
  tasks: {
    tabs: { All: "All", Social: "Social", Reviews: "Reviews", Apps: "Apps", "Sign Up": "Sign Up", Other: "Other" },
    searchPlaceholder: "Search tasks by title or category...",
    searchAria: "Search available tasks",
    clearSearch: "Clear search",
    heroTitleLine1: "Complete Tasks",
    heroTitleLine2: "Earn More!",
    heroSubtitle: "Follow channels, like posts, and complete simple tasks.",
    viewTasks: "View Tasks",
    taskStats: "Task Stats",
    myCompleted: "My Completed",
    availableTasks: "Available Tasks",
    statCompleted: "Completed",
    statEarned: "Task Earned",
    statInReview: "In Review",
    tabAvailable: (n) => `Available (${n})`,
    tabPending: (n) => `Pending (${n})`,
    tabCompleted: (n) => `Completed (${n})`,
    tabDeclined: (n) => `Declined (${n})`,
    declinedAlertTitle: (n) => `${n} Declined ${n === 1 ? "Task" : "Tasks"} Ready to Resubmit`,
    declinedAlertSub: "Tap here to review feedback and upload updated proof",
    loading: "Loading tasks...",
    noMatch: "No available tasks match your filter.",
    resetFilters: "Reset Filters",
    allCaughtUp: "You're All Caught Up!",
    allCaughtUpDesc: "All currently available tasks have already been submitted. Track your progress in Pending or Completed.",
    viewPendingBtn: (n) => `View ${n} Pending`,
    resubmitDeclinedBtn: (n) => `Resubmit ${n} Declined`,
    noActiveTasks: "No active tasks available right now. Check back soon!",
    instant: "Instant",
    autoPostbackLabel: "Auto Verify",
    declinedResubmit: "Declined · Resubmit",
    tapUploadProof: "Tap to upload updated proof",
    slotsLeft: (a, t) => `${a}/${t} slots left`,
    inReviewCount: (n) => `${n} in review`,
    awaitingReview: (n) => `${n} ${n === 1 ? "task" : "tasks"} awaiting review`,
    pendingAmount: (c) => `+${c} pending`,
    noPendingTitle: "No Tasks Pending Review",
    noPendingDesc: "Tasks you submit will appear here while waiting for verification.",
    submittedOn: (d) => `Submitted ${d}`,
    pendingReviewBadge: "Pending Review",
    completedCountLabel: (n) => `${n} ${n === 1 ? "task" : "tasks"} completed`,
    totalEarnedLabel: (c) => `Total Earned: +${c}`,
    noCompletedTitle: "No Completed Tasks Yet",
    noCompletedDesc: "Complete available tasks and earn rewards straight into your wallet.",
    approvedBadge: "Approved",
    completedOn: (d) => `Completed ${d}`,
    declinedBadge: "Declined",
    reviewedOn: (d) => `Reviewed ${d}`,
    tapFixResubmit: "Tap to fix & resubmit proof",
    maxAttemptsReached: (m) => `Maximum resubmission limit (${m}) reached`,
    noLongerAccepting: "Task is no longer accepting submissions",
  },
  taskDetails: {
    backToTasks: "Back to Tasks",
    loadingDetails: "Loading task details...",
    unavailableTitle: "Task Unavailable",
    unavailableDesc: "This task could not be found or is no longer active.",
    instantVerify: "Instant Verify",
    slotsLeft: (r, m) => `${r}/${m} Slots Left`,
    inReview: (n) => `${n} in review`,
    minSuffix: (m) => `~${m} min`,
    instructions: "Instructions",
    autoStep1: 'Tap "Open Channel / Group" below and join using this Telegram account.',
    autoStep2: 'Return here and tap "Verify & Claim" for instant automatic verification.',
    autoStep3: "Your reward is credited to your wallet immediately — no screenshot required.",
    manualStep1: "Open the task link and follow the requirements carefully.",
    manualStep2: "Take a clear screenshot showing task completion.",
    manualStep3: "Upload your screenshot proof below for verification.",
    openChannelGroup: "Open Channel / Group",
    openTaskLink: "Open Task Link",
    verifiedCredited: "Verified & Credited!",
    proofSubmitted: "Proof Submitted!",
    autoCreditedDesc: (c) => `+${c} has been added directly to your wallet balance.`,
    manualSubmittedDesc: "Your proof has been received and moved to Pending Review.",
    completedEarned: (c) => `Completed · +${c} Earned`,
    pendingReviewTitle: (c) => `Pending Review · +${c}`,
    submissionDeclined: "Submission Declined",
    submittedOnNote: (d, n) => `Submitted on ${d}.${n ? ` Note: ${n}` : ""}`,
    maxAttemptsDesc: (m) => `Maximum resubmission attempts (${m}) reached for this task.`,
    noSlotsResubmitDesc: "Resubmission is unavailable because this task has no remaining open slots.",
    browseAvailable: "Browse Available Tasks",
    slotsReservedMsg: (p) => `All remaining slots (${p}) are currently reserved by submissions under review.`,
    slotsFilledMsg: "All available slots for this task have been filled.",
    prevDeclined: "Previous Submission Declined",
    attemptOf: (c, m) => `Attempt ${c} of ${m}`,
    fixIssueHint: "Fix the issue noted above and submit updated proof below.",
    verifyingMembership: "Verifying Membership...",
    verifyAndClaim: (c) => `Verify & Claim +${c}`,
    yourTgUsername: "Your Telegram Username",
    screenshotProof: "Screenshot Proof",
    tapSelectShot: "Tap to select screenshot",
    fileFormatHint: "PNG, JPG, WebP up to 5MB",
    submitting: "Submitting...",
    resubmitBtn: "Resubmit Verification",
    submitBtn: "Submit Verification",
    errValidImage: "Please upload a valid image file (PNG, JPG, JPEG, WebP).",
    errImageSize: "Image size must be less than 5MB.",
    errReopenTg: "Authentication required. Please reopen Payvora inside Telegram.",
    errInactive: "This task is no longer accepting submissions.",
    errCannotResubmit: "This submission cannot be resubmitted.",
    errEnterUsername: "Please enter your Telegram username.",
    errAttachProof: "Please attach a screenshot proof.",
    errSubmitFailed: "Submission failed. Please try again.",
    errVerifyFailed: "Verification failed. Make sure you have joined the channel and try again.",
    optimizingProof: "Optimizing image...",
    uploadingProof: "Uploading proof...",
    verifyingProof: "Securing & submitting...",
    proofCommentLabel: "Proof Comment / Report",
    proofCommentOptional: "Optional",
    proofCommentPlaceholder: "Enter any proof requested above (e.g., username, profile link, email, code, or short note)...",
    proofScreenshotsLabel: "Proof Screenshots",
    addMoreShot: "Add screenshot",
    errMaxScreenshots: "You can attach up to 3 screenshots maximum.",
    cpaAutoBadge: "Auto Track",
    cpaStep1: 'Tap "Start & Track Task" below so Payvora attaches your personal tracking ID.',
    cpaStep2: "Complete all required offer steps cleanly in the opened page without VPN.",
    cpaStep3: "Your wallet is credited automatically when the partner confirms — no screenshot needed.",
    startTrackCpa: (c) => `Start & Track Task (+${c})`,
    launchingCpa: "Generating tracked link...",
    cpaTrackingActiveTitle: "Tracking Active",
    cpaTrackingActiveDesc: "Your personal click ID is active. Once you finish the task, return here or tap Check Status.",
    checkCpaStatusBtn: "Check Completion Status",
    checkingCpaStatus: "Checking status...",
    cpaNotConfirmedYet: "Not confirmed by partner yet. Finish all steps cleanly without VPN and check again shortly.",
    cpaCreditedTitle: "Partner Verified & Credited!",
  },
  offerwall: {
    earnMore: "Earn More",
    chooseOfferwall: "Choose an Offerwall",
    chooseDesc: "Select a partner below to start earning rewards.",
    earnedLabel: (c) => `Earned: ${c}`,
    completedLabel: (n) => `${n} completed`,
    vpnDetectedTitle: "VPN or Proxy Detected",
    vpnDetectedDesc: "Please disable your VPN or proxy connection, then tap Retry.",
    partnersTitle: "Offerwall Partners",
    activityTitle: "My Offer Activity",
    partnersSub: "Complete offers from our trusted partners and earn rewards.",
    activitySub: "Track completed postbacks and pending rewards.",
    activityBtn: "Activity",
    partnersBtn: "Partners",
    showingCategory: (c) => `Showing partners for ${c}`,
    showAll: "Show All",
    reportTitle: "Report Missing Offer Reward",
    reportDesc: "Include the date and goal or level completed (minimum 10 characters).",
    reportPlaceholder: "Explain what step or level you finished...",
    submitting: "Submitting...",
    submitReview: "Submit Review",
    reloadTitle: "Reload",
    openBrowserTitle: "Open in Browser",
    connectingTo: (n) => `Connecting to ${n}...`,
    authReqMsg: (bot) => `Please open Payvora via @${bot} before opening partner offerwalls.`,
    historyUnavailTitle: "History Unavailable",
    historyUnavailMsg: "Could not load your offer activity.",
    ticketSubmittedTitle: "Support Ticket Submitted",
    ticketSubmittedMsg: (bot) => `Our team received your missing-reward inquiry. You will receive a @${bot} update once reviewed.`,
    couldNotSubmitTitle: "Could Not Submit",
    tryAgainMsg: "Please try again.",
    trustedPartner: "Trusted Partner",
    comingSoon: "Coming Soon",
    openBtn: "Open",
    soonBtn: "Soon",
    noMatchTitle: "No Matching Offerwall Partners",
    noPartnersTitle: "No Offerwall Partners Available",
    noMatchDesc: "No partner companies matched the selected filter.",
    noPartnersDesc: "Partner offerwalls are temporarily hidden by the administrator. Please check back soon.",
    showAllPartners: "Show All Partners",
    noActivityTitle: "No Partner Activity Yet",
    noActivityDesc: "Open any partner company to complete games, apps, or surveys. Your automatic credits will appear here.",
    partnerCompletions: "Partner Offer Completions",
    offerProgress: "Offer Progress & Completions",
    rewardTickets: "Reward Support Tickets",
    missingRewardBtn: "Missing Reward?",
    replyPrefix: "Reply:",
    partnerFallbackDesc: "Complete offers and earn rewards.",
    partnerFallbackHighlight: "Verified Rewards",
    partnerFallbackRegion: "Global",
    partnerCopy: {
      cpagrip: { description: "Complete offers, app installs and surveys.", highlight: "Direct Offers", region: "Global" },
      mylead: { description: "Install apps, complete surveys and more.", highlight: "High Rewards", region: "Global Offers" },
      ayet: { description: "Play games, complete tasks and earn rewards.", highlight: "Best Offers", region: "Worldwide" },
      lootably: { description: "Install apps, play games and get rewarded.", highlight: "Top Rewards", region: "Global" },
      torox: { description: "Complete offers and boost your earnings.", highlight: "Premium Offers", region: "Global" },
      adgate: { description: "Complete offers and earn rewards.", highlight: "Great Rewards", region: "Global" },
      cpx: { description: "Answer paid market surveys with instant credit.", highlight: "Instant Credit", region: "Global" },
      tapjoy: { description: "Play featured games and earn coin rewards.", highlight: "Game Tasks", region: "Global" },
    },
    statusLabels: {
      completed: "Completed",
      credited: "Completed",
      resolved: "Resolved",
      pending: "Pending",
      investigating: "Investigating",
      open: "Open",
      reversed: "Reversed",
      failed: "Failed",
      rejected: "Rejected",
      started: "Started",
    },
  },
  wallet: {
    payvoraBalance: "Payvora Balance",
    suspended: "Account Suspended",
    verifiedPayout: "Verified Payout Account",
    withdrawFunds: "Withdraw Funds",
    historyTab: (n) => `History (${n})`,
    pausedTitle: "Withdrawals Temporarily Paused",
    maintDefault: "Platform is undergoing scheduled maintenance.",
    pausedDefault: "Admins have temporarily paused new payout requests. Please try again later.",
    selectMethod: "Select Payout Method",
    minBadge: (u) => `Min $${u}`,
    noMethods: "No payout methods are currently enabled. Please contact support.",
    stablecoin: "Stablecoin",
    methodDesc: {
      usdt: "Direct Tether USD payout to your TRC20 wallet",
      usdt_bep20: "Direct Tether USD payout on BNB Smart Chain",
      trx: "Direct crypto payout to your TRON wallet",
    },
    amountLabel: "Withdrawal Amount ($)",
    maxBtn: "MAX",
    addressLabels: {
      usdt: "USDT Address (TRC20)",
      usdt_bep20: "USDT Address (BEP20 / BSC)",
      trx: "TRON (TRX) Wallet Address",
    },
    processing: "Processing...",
    pausedBtn: "Withdrawals Paused",
    requestPayout: "Request Payout",
    txHistory: "Transaction History",
    loadingHistory: "Loading history...",
    noTxYet: "No transactions recorded yet. Complete offers to begin earning!",
    advRefComm: "Advertiser Referral Commission",
    advRefRev: "Advertiser Referral Reversal",
    showMore: (n) => `Show More (${n} remaining)`,
    securityNotice: (u, c) => `All payouts are reviewed and verified manually within 24 hours. Minimum payout is $${u} (${c}).`,
    errAddressEmpty: "Please enter your recipient wallet address.",
    errTrc20: "Please enter a valid TRON (TRC20 / TRX) address starting with 'T' (34 characters).",
    errBep20: "Please enter a valid BNB Smart Chain (BEP20) address starting with '0x' (42 characters).",
    authReqMsg: (bot) => `Please launch Payvora from @${bot} to submit a withdrawal.`,
    selectMethodTitle: "Select Method",
    selectMethodMsg: "Please choose an available payment method to withdraw.",
    minAmountTitle: "Minimum Amount",
    minAmountMsg: (u) => `The minimum withdrawal amount is $${u}.`,
    insuffTitle: "Insufficient Balance",
    insuffMsg: (u) => `Your balance is $${u}. Please enter a valid amount.`,
    invalidAddrTitle: "Invalid Address",
    wdSubmittedTitle: "Withdrawal Submitted!",
    wdSubmittedMsg: (u, m) => `Your withdrawal of $${u} via ${m} has been submitted and queued for review.`,
    wdFailedTitle: "Withdrawal Failed",
    wdFailedMsg: "Unable to submit withdrawal. Please verify your balance and address.",
    statusLabels: {
      pending: "Pending",
      processing: "Processing",
      completed: "Completed",
      approved: "Approved",
      paid: "Paid",
      rejected: "Rejected",
      reversed: "Reversed",
      failed: "Failed",
    },
  },
  referrals: {
    inviteTitle: "Invite Friends & Earn",
    inviteDesc: (w) => `Earn ${w}% of Payvora's profit—credited instantly in Coins—whenever friends you invite complete tasks or offers.`,
    invitePausedDesc: "Referral commission bonuses are temporarily paused by administrators.",
    inviteFriendsBtn: "Invite Friends",
    copyLinkBtn: "Copy Link",
    friendsInvited: "Friends Invited",
    offerwallCommission: "Referral Earnings",
    myReferralsTitle: (n) => `My Referrals (${n})`,
    loadingReferrals: "Loading referrals...",
    noReferralsYet: "No referrals yet. Share your invite link to start earning together!",
    joinedDate: (d) => `Joined ${d}`,
    showMore: (n) => `Show More (${n} remaining)`,
    shareMessage: "Join me on Payvora and earn money completing simple offers and surveys!",
    earnedFromFriend: "Earned",
    accruingRemainder: (coins) => `Accruing: ${coins} Coins (auto-credits at 0.1 Coins)`,
    pendingAdvBonus: (coins) => `Pending advertiser commission: +${coins}`,
  },
  profile: {
    memberFallback: "Payvora Member",
    tgIdPrefix: "Telegram ID:",
    notConnected: "Not Connected",
    active: "Active",
    suspended: "Suspended",
    channelVerified: "Channel Verified",
    verificationPending: "Verification Pending",
    accountId: "Account ID",
    walletBalance: "Wallet Balance",
    languageTitle: "App & Bot Language",
    languageSubtitle: "Synced automatically with Telegram Bot",
    languageSyncedHint: (bot) => `Applies to Mini App & @${bot}`,
    languageSavedMsg: (lbl) => `Language synced to ${lbl}`,
    inviteTitle: "Invite Friends & Earn",
    inviteSubActive: (p) => `Earn ${p}% profit share in Coins`,
    inviteSubPaused: "Referral program updates & history",
    wdHistoryTitle: "Withdrawal History",
    wdHistorySub: "View transactions and receipts",
    communityTitle: "Join Telegram Community",
    communitySub: "Get latest updates and bonuses",
    alertsTitle: "Bot Chat Notifications",
    alertsSub: (bot) => `Manage alerts sent to @${bot} chat`,
    supportTitle: "Help & Support",
    supportSub: "Message admins privately",
  },
  support: {
    title: "Help & Support",
    subtitle: "Send a private message directly to Payvora administrators. Only admins can read your message.",
    confidentialInbox: "Admin-only confidential inbox",
    sentTitle: "Message Sent to Admin",
    sentDesc: (bot) => `Your support request has been saved securely. Any admin reply will appear below and in your @${bot} notifications.`,
    reference: "Reference",
    sendAnother: "Send Another",
    backToProfile: "Back to Profile",
    topic: "Topic",
    topics: { general: "General", tasks: "Tasks", offers: "Offers", withdrawal: "Withdrawal", account: "Account", bug: "Bug Report" },
    subject: "Subject",
    subjectPlaceholder: "Brief summary of your issue...",
    message: "Message",
    messagePlaceholder: "Write your message here (task name, withdrawal address, or details)...",
    sending: "Sending to Admin...",
    sendBtn: "Send Message to Admin",
    myTickets: "My Support Tickets",
    loadingTickets: "Loading your tickets...",
    noTickets: "No support tickets submitted yet. Any message you send to Payvora admins will appear here along with replies.",
    adminReply: "Admin Reply",
    errSubjectMin: "Please enter a short subject (at least 3 characters).",
    errMessageMin: "Please enter a clear message (at least 5 characters).",
    errSendFailed: "Failed to send your message. Please try again.",
    unableToSendTitle: "Unable to Send",
    statusLabels: { open: "Open", in_progress: "In Progress", resolved: "Resolved", closed: "Closed" },
  },
  suspension: {
    titlePrefix: "Account",
    titleSuspendedHighlight: "Suspended",
    titleReviewPrefix: "Account",
    titleReviewHighlight: "Under Review",
    subtitleTemporary: "Your Payvora account has been temporarily restricted due to a policy violation.",
    subtitlePermanent: "Your Payvora account has been permanently suspended due to a policy violation.",
    subtitleUnderReview: "Your Payvora account is currently under security review by our moderation team.",
    detailsHeading: "Suspension Details",
    reviewHeading: "Review Details",
    statusLabel: "Status",
    statusSuspended: "Suspended",
    statusPermanent: "Permanently Suspended",
    statusUnderReview: "Under Review",
    reasonLabel: "Reason",
    typeLabel: "Suspension Type",
    typeTemporary: "Temporary",
    typePermanent: "Permanent",
    typeUnderReview: "Under Review",
    durationLabel: "Duration",
    reviewDateLabel: "Review Date",
    untilPrefix: (d) => `Until ${d}`,
    daysRemaining: (d) => `${d} Day${d === 1 ? "" : "s"}`,
    lessThanDay: "Under 24 Hours",
    pendingReviewTiming: "Pending Review",
    appealEligibilityLabel: "Appeal Eligibility",
    appealEligibleValue: "Review Eligible",
    appealClosedValue: "Final Decision · No Appeal",
    reviewStatusLabel: "Request Status",
    reviewStatusPending: "Pending Security Check",
    reviewStatusSubmitted: "Submitted · Under Review",
    reviewStatusInProgress: "Under Investigation",
    reviewStatusReplied: "Admin Replied · Check Updates",
    caseIdLabel: "Case ID",
    needHelpTitle: "Need Help?",
    needHelpTemporary: "If you believe this action was made by mistake, please contact our support team to request a review.",
    needHelpPermanentAppeal: "If you believe this permanent decision was made by mistake, you can contact support with your Case ID to request a final review.",
    needHelpPermanentClosed: "This permanent enforcement decision is final and ineligible for further appeal.",
    needHelpUnderReview: "Our moderation team is reviewing your case. You can check your request status and replies below.",
    contactSupportBtn: "Contact Support",
    viewDetailsBtn: "View Suspension Details",
    securityFooter: "Payvora Account Security",
    supportSheetTitle: "Contact Support",
    supportSheetSubtitle: (c) => `Submit a review request or message support under Case #${c}.`,
    appealDisabledTitle: "Appeals Closed for This Case",
    appealDisabledDesc: "This permanent suspension has been marked as a final decision and cannot accept new appeal submissions.",
    appealSubjectDefault: (c) => `Review Request - Case #${c}`,
    subjectLabel: "Subject",
    messageLabel: "Your Message",
    messagePlaceholder: "Explain why you are requesting a review of this decision...",
    sendAppealBtn: "Submit Request",
    sendingAppeal: "Submitting...",
    appealSubmittedTitle: "Request Submitted",
    appealSubmittedDesc: (ref) => `Your case review (${ref}) has been sent to Payvora Support.`,
    yourRequests: "Review & Support Requests",
    noRequestsYet: "No support requests submitted for this case yet.",
    adminReplyLabel: "Admin Response",
    refreshStatusBtn: "Refresh Case Status",
    checkingStatus: "Checking...",
    statusStillRestricted: "Your account remains restricted while under review.",
    modalDetailsTitle: "Suspension Details",
    restrictedOnLabel: "Restricted On",
    scheduledLiftLabel: "Scheduled End / Review",
    moderationNoteLabel: "Moderation Notes",
    defaultNote: "Access was restricted following an automated or administrator policy compliance review.",
    restrictedFeaturesTitle: "Affected Features",
    restrictedFeaturesDesc: "Tasks, offerwalls, daily check-in rewards, and withdrawals are paused until this restriction is resolved.",
    closeBtn: "Close",
  },
};

const so: AppTranslations = {
  common: {
    back: "Dib u noqo",
    cancel: "Ka noqo",
    ok: "Haye",
    retry: "Isku day mar kale",
    refresh: "Cusboonaysii",
    loading: "Waa la soo dejinayaa...",
    copy: "Nuqul ka qaado",
    copied: "La koobiyay!",
    earned: "La kasbaday",
    completed: "Dhammaaday",
    pending: "Sugaya",
    reasonPrefix: "Sababta:",
  },
  splash: {
    tagline: "Shaqee · Ciyaar · La bax",
    connectingTelegram: "Waxaa lagu xirmayaa Telegram",
    verifyingSession: "Waxaa la xaqiijinayaa akoonka",
    syncingWallet: "Waxaa la cusboonaysiinayaa jeebka",
    ready: "Diyaar",
    slowNetwork: "Xiriirku waa gaabis, weli waa la xaqiijinayaa...",
    retryConnection: "Isku day mar kale",
    securedViaTelegram: "Ammaan ah iyadoo loo marayo Telegram",
  },
  gates: {
    vpnTitle: "Xayiraad Amni",
    vpnBody: "Galitaanka waa la diiday maadaama VPN ama Proxy la ogaaday. Fadlan dami VPN-ka oo dib u fur.",
    authFailedTitle: "Xaqiijintu Way Fashilantay",
    openAppTitle: "Barnaamijka Telegram ee Payvora",
    openAppBody: "Ka fur barnaamijka gudaha bot-kaaga rasmiga ah ee Telegram si aad si ammaan ah ugu xirto akoonkaaga.",
    retryVerification: "Isku day Xaqiijinta",
    verifying: "Waa la xaqiijinayaa...",
    openInBot: (bot) => `Ka fur @${bot}`,
    authRequired: "Xaqiijin Ayaa Loo Baahan Yahay",
    restartFromBot: (err, bot) => `${err}. Fadlan dib uga soo bilow @${bot}.`,
    joinChannelTitle: "Ku Biir Kanaalka Rasmiga ah",
    joinChannelBody: "Si aad u furto jeebkaaga Payvora, u hesho abaalmarino, una aragto warbixinnada lacag-bixinta, fadlan marka hore ku biir kanaalkeenna Telegram.",
    joinHandle: (h) => `Ku biir @${h}`,
    step1Desc: "Hoos ka riix Ku Biir, xubin noqo, kadib soo noqo",
    verifyMembership: "Xaqiiji Xubinnimada",
    step2Desc: "Hubin degdeg ah ayaa hawlgelinaysa akoonkaaga",
    verifyingMembership: "Waxaa la xaqiijinayaa xubinnimada...",
    verifyContinue: "Xaqiiji & Sii wad",
    verifiedFooter: "Waxaa si ammaan ah u xaqiijiyay Telegram Bot API",
    notConfirmedErr: (h) => `Xubinnimada @${h} weli lama xaqiijin. Riix Ku biir @${h}, ku biir kanaalka, kadibna riix Xaqiiji & Sii wad.`,
  },
  nav: {
    home: "Hoyga",
    offers: "Dalabyo",
    tasks: "Hawlo",
    wallet: "Jeebka",
    profile: "Akoonka",
    telegramMember: "Xubin Telegram ah",
    memberFallback: "Xubin Payvora",
    openInboxUnread: (c) => `Fur ogeysiisyada (${c} aan la akhrin)`,
    openInbox: "Fur sanduuqa ogeysiisyada",
  },
  alerts: {
    title: "Ogeysiisyada",
    unreadLabel: (c) => `${c} ogeysiis oo aan la akhrin`,
    syncedWithBot: (bot) => `La xiriirta @${bot}`,
    inbox: "Sanduuqa",
    preferences: "Dooqyada",
    markAllRead: "Dhammaan calaamadee",
    loading: "Waa la soo rarayo ogeysiisyada...",
    emptyTitle: "Weli ogeysiisyo ma jiraan",
    emptyDesc: "Ansixinta hawlaha, komishanka casuumadda, cusboonaysiinta lacag-bixinta, iyo jawaabaha maamulka halkan ayay ka soo bixi doonaan.",
    unreadTag: "Aan la akhrin",
    justNow: "Hadda",
    minsAgo: (m) => `${m}d kahor`,
    hoursAgo: (h) => `${h}s kahor`,
    catReferral: "Casuumad",
    catTask: "Hawl",
    catOffer: "Dalab",
    catSystem: "Nidaam",
    prefsInfo: (bot) => `Ogeysiisyada waxaa lagu soo diraa sanduuqan iyo toos gudaha @${bot} Telegram chat.`,
    prefTgTitle: "Ogeysiisyada Bot-ka Telegram",
    prefTgDesc: (bot) => `Ku hel dhammaan ogeysiisyada toos gudaha @${bot}`,
    prefRefTitle: "Ogeysiisyada Casuumadda",
    prefRefDesc: "Ogeysiis marka saaxiib ku biiro ama komishan la helo",
    prefTaskTitle: "Ogeysiisyada Hawlaha",
    prefTaskDesc: "Ogeysiisyada hawlaha cusub, dirista & ansixinta",
    prefOfferTitle: "Ogeysiisyada Offers & Sahannada",
    prefOfferDesc: "Ogeysiis marka abaalmarinta offerwall & sahannada lagu shubo",
    openBotChat: (bot) => `Fur @${bot} Chat`,
  },
  dashboard: {
    maintenanceDefault: "Payvora waxaa ka socda dayactir qorshaysan. Lacag-labixidda si ku meel gaar ah waa loo hakiyay.",
    availableBalance: "Haraaga Diyaarka ah",
    offers: "Dalabyo",
    tasks: "Hawlo",
    withdraw: "La bax",
    friends: "Saaxiibbo",
    dailyCheckIn: "Check-In Maalinle ah",
    coinSingular: "Coin",
    coinPlural: "Coins",
    dailySubActive: (pts) => `Qaado +${pts} Coins 24-kii saacba mar`,
    dailySubPaused: "Abaalmarinta maalinlaha ah si ku meel gaar ah waa loo hakiyay",
    claim: "Qaado",
    claiming: "Waa la qaadayaa...",
    claimed: "La qaatay",
    paused: "La hakiyay",
    authReqTitle: "Xaqiijin Loo Baahan Yahay",
    authReqMsg: (bot) => `Fadlan Payvora ka fur @${bot} si aad u xaqiijiso akoonkaaga kahor intaadan qaadan abaalmarinta.`,
    dailySuccessTitle: "Abaalmarintii Maalinlaha Waa La Qaatay!",
    dailySuccessMsg: (pts, unit) => `Waxaa lagugu shubay +${pts} ${unit} toos jeebkaaga Payvora.`,
    dailyAlreadyMsg: "Abaalmarinta maanta horay ayaad u qaadatay.",
    sessionExpiredTitle: "Fadhigii Waa Dhacay",
    sessionExpiredMsg: (bot) => `Fadhigaaga Telegram wuu dhacay. Fadlan dib uga soo fur app-ka @${bot}.`,
    dailyErrMsg: "Lama qaadan karo abaalmarinta hadda. Fadlan isku day mar dambe.",
    partnerOfferwalls: "Shirkadaha Offerwalls",
    viewPartners: "Arag Shirkadaha",
    surveysBadge: "Sahanno",
    paidSurveys: "Sahanno Lacag Leh",
    paidSurveysDesc: "Ka jawaab sahanno oo hel abaalmarin",
    openSurveyWalls: "Fur Sahannada",
    gamesAppsBadge: "Ciyaaro & Apps",
    offerPartners: "Shirkadaha Dalabyada",
    offerPartnersDesc: "MyLead & hawlaha ciyaaraha",
    openOfferwalls: "Fur Offerwalls",
    approvedTasks: "Hawlaha La Ansixiyay",
    pendingReview: "Dib-u-eegis Sugaya",
    inviteTitle: "Casuun Asxaabta & Kasbo",
    inviteBonus: (pct) => `Ka hel ${pct}% faa'iidada Payvora oo Coins ah!`,
    inviteFallback: "La wadaag linkigaaga casuumadda oo la soco",
    inviteNow: "Casuun Hadda",
  },
  tasks: {
    tabs: { All: "Dhammaan", Social: "Bulsho", Reviews: "Qiimeyn", Apps: "Apps", "Sign Up": "Isdiiwaangelin", Other: "Kale" },
    searchPlaceholder: "Raadi hawl magac ama qayb...",
    searchAria: "Raadi hawlaha diyaarka ah",
    clearSearch: "Nadiifi raadinta",
    heroTitleLine1: "Dhammaystir Hawlaha",
    heroTitleLine2: "Kasbo Wax Badan!",
    heroSubtitle: "Raac kanaallada, ka hel qoraallada, oo qabo hawlo fudud.",
    viewTasks: "Arag Hawlaha",
    taskStats: "Tirakoobka Hawlaha",
    myCompleted: "Kuwaygii Dhammaaday",
    availableTasks: "Hawlaha Diyaarka ah",
    statCompleted: "Dhammaaday",
    statEarned: "Laga Kasbaday",
    statInReview: "Dib-u-eegis",
    tabAvailable: (n) => `Diyaar (${n})`,
    tabPending: (n) => `Sugaya (${n})`,
    tabCompleted: (n) => `Dhammaaday (${n})`,
    tabDeclined: (n) => `La Diiday (${n})`,
    declinedAlertTitle: (n) => `${n} ${n === 1 ? "Hawl" : "Hawlood"} oo La Diiday oo Dib Loo Diri Karo`,
    declinedAlertSub: "Halkan riix si aad u aragto sababta oo caddayn cusub u dirto",
    loading: "Waa la soo dejinayaa hawlaha...",
    noMatch: "Ma jiraan hawlo u dhigma raadintaada.",
    resetFilters: "Dib u celi Shaandhada",
    allCaughtUp: "Dhammaan Waad Qabatay!",
    allCaughtUpDesc: "Dhammaan hawlaha hadda jira horay ayaad u dirtay. Kala soco Sugaya ama Dhammaaday.",
    viewPendingBtn: (n) => `Arag ${n} Sugaya`,
    resubmitDeclinedBtn: (n) => `Dib u dir ${n} La Diiday`,
    noActiveTasks: "Hadda hawlo firfircoon ma jiraan. Dib u eeg dhowaan!",
    instant: "Degdeg",
    autoPostbackLabel: "Toos u Xaqiiji",
    declinedResubmit: "La Diiday · Dib u dir",
    tapUploadProof: "Riix si aad u dirto caddayn cusub",
    slotsLeft: (a, t) => `${a}/${t} boos haray`,
    inReviewCount: (n) => `${n} dib-u-eegis`,
    awaitingReview: (n) => `${n} ${n === 1 ? "hawl" : "hawlood"} oo sugaya hubin`,
    pendingAmount: (c) => `+${c} sugaya`,
    noPendingTitle: "Ma Jiraan Hawlo Sugaya Hubin",
    noPendingDesc: "Hawlaha aad dirto halkan ayay ka soo bixi doonaan inta la hubinayo.",
    submittedOn: (d) => `La diray ${d}`,
    pendingReviewBadge: "Sugaya Hubin",
    completedCountLabel: (n) => `${n} ${n === 1 ? "hawl" : "hawlood"} dhammaaday`,
    totalEarnedLabel: (c) => `Wadarta La Helay: +${c}`,
    noCompletedTitle: "Weli Hawlo Ma Dhammaan",
    noCompletedDesc: "Qabo hawlaha diyaarka ah si aad toos abaalmarin uga hesho jeebkaaga.",
    approvedBadge: "La Ansixiyay",
    completedOn: (d) => `Dhammaaday ${d}`,
    declinedBadge: "La Diiday",
    reviewedOn: (d) => `La hubiyay ${d}`,
    tapFixResubmit: "Riix si aad u saxdo oo dib ugu dirto",
    maxAttemptsReached: (m) => `Xadka dib-u-dirista (${m}) waa la gaaray`,
    noLongerAccepting: "Hawshu hadda ma aqbalayso diris cusub",
  },
  taskDetails: {
    backToTasks: "Ku noqo Hawlaha",
    loadingDetails: "Waa la soo rarayo faahfaahinta...",
    unavailableTitle: "Hawshu Ma Diyaarsana",
    unavailableDesc: "Hawshan lama helin ama hadda ma shaqaynayso.",
    instantVerify: "Xaqiijin Degdeg ah",
    slotsLeft: (r, m) => `${r}/${m} Boos Haray`,
    inReview: (n) => `${n} dib-u-eegis`,
    minSuffix: (m) => `~${m} daq`,
    instructions: "Tilmaamaha",
    autoStep1: 'Hoosta ka riix "Fur Kanaalka / Kooxda" oo ku biir adigoo adeegsanaya akoonkan Telegram.',
    autoStep2: 'Halkan ku soo noqo oo riix "Xaqiiji & Qaado" si degdeg ah.',
    autoStep3: "Abaalmarintaada toos ayaa jeebkaaga loogu shubayaa — looma baahna sawir.",
    manualStep1: "Fur linkiga hawsha oo si taxaddar leh u raac shuruudaha.",
    manualStep2: "Ka qaad sawir (screenshot) cad oo muujinaya inaad hawsha dhammaysay.",
    manualStep3: "Hoosta ku soo geli sawirka caddaynta si loo hubiyo.",
    openChannelGroup: "Fur Kanaalka / Kooxda",
    openTaskLink: "Fur Linkiga Hawsha",
    verifiedCredited: "La Xaqiijiyay & La Shubay!",
    proofSubmitted: "Caddaynta Waa La Diray!",
    autoCreditedDesc: (c) => `+${c} si toos ah ayaa loogu daray haraaga jeebkaaga.`,
    manualSubmittedDesc: "Caddayntaada waa la helay waxaana loo wareejiyay Sugaya Hubin.",
    completedEarned: (c) => `Dhammaaday · +${c} La Helay`,
    pendingReviewTitle: (c) => `Sugaya Hubin · +${c}`,
    submissionDeclined: "Dirista Waa La Diiday",
    submittedOnNote: (d, n) => `La diray ${d}.${n ? ` Qoraal: ${n}` : ""}`,
    maxAttemptsDesc: (m) => `Isku dayga ugu badan (${m}) ee hawshan waa la gaaray.`,
    noSlotsResubmitDesc: "Dib-u-diristu ma furna maxaa yeelay boosashii hawsha way buuxsameen.",
    browseAvailable: "Eeg Hawlaha Diyaarka ah",
    slotsReservedMsg: (p) => `Dhammaan boosaska haray (${p}) waxaa haya dirisyo la hubinayo.`,
    slotsFilledMsg: "Dhammaan boosaska hawshan way buuxsameen.",
    prevDeclined: "Diristii Hore Waa La Diiday",
    attemptOf: (c, m) => `Isku dayga ${c} ee ${m}`,
    fixIssueHint: "Sax ciladda kor ku xusan oo soo dir caddayn cusub.",
    verifyingMembership: "Waxaa la xaqiijinayaa...",
    verifyAndClaim: (c) => `Xaqiiji & Qaado +${c}`,
    yourTgUsername: "Username-kaaga Telegram",
    screenshotProof: "Sawirka Caddaynta",
    tapSelectShot: "Riix si aad u doorato sawir",
    fileFormatHint: "PNG, JPG, WebP ilaa 5MB",
    submitting: "Waa la dirayaa...",
    resubmitBtn: "Dib u dir Xaqiijinta",
    submitBtn: "Dir Xaqiijinta",
    errValidImage: "Fadlan soo geli sawir sax ah (PNG, JPG, JPEG, WebP).",
    errImageSize: "Cabirka sawirku waa inuu ka yaraadaa 5MB.",
    errReopenTg: "Xaqiijin loo baahan yahay. Fadlan dib uga fur Payvora gudaha Telegram.",
    errInactive: "Hawshan hadda ma aqbalayso diris.",
    errCannotResubmit: "Diristan dib looma diri karo.",
    errEnterUsername: "Fadlan geli username-kaaga Telegram.",
    errAttachProof: "Fadlan ku lifaaq sawir caddayn ah.",
    errSubmitFailed: "Diristu way fashilantay. Isku day mar kale.",
    errVerifyFailed: "Xaqiijintu way fashilantay. Hubi inaad ku biirtay kanaalka oo mar kale isku day.",
    optimizingProof: "Sawirka waa la fududeynayaa...",
    uploadingProof: "Sawirka waa la dirayaa...",
    verifyingProof: "Waa la hubinayaa & la gudbinayaa...",
    proofCommentLabel: "Faallo / Warbixinta Caddaynta",
    proofCommentOptional: "Ikhtiyaari",
    proofCommentPlaceholder: "Halkan ku qor wixii laguugu dalbaday kor (tusaale: username, link profile, email, code, ama faahfaahin)...",
    proofScreenshotsLabel: "Sawirrada Caddaynta",
    addMoreShot: "Ku dar sawir",
    errMaxScreenshots: "Ugu badnaan 3 sawir oo keliya ayaad soo gelin kartaa.",
    cpaAutoBadge: "Xaqiijin Toos ah",
    cpaStep1: 'Hoosta ka riix "Bilow & Raac Hawsha" si Payvora ugu xirto aqoonsigaaga gaarka ah.',
    cpaStep2: "Ku dhammaystir dhammaan shuruudaha bogga furma adigoo aan isticmaalin VPN.",
    cpaStep3: "Abaalmarinta toos ayaa jeebkaaga loogu shubayaa marka shirkaddu xaqiijiso — sawir looma baahna.",
    startTrackCpa: (c) => `Bilow & Raac Hawsha (+${c})`,
    launchingCpa: "Waxaa la samaynayaa link la socdo...",
    cpaTrackingActiveTitle: "La-socodku Wuu Shaqaynayaa",
    cpaTrackingActiveDesc: "Aqoonsigaaga gaarka ah wuu firfircoon yahay. Markaad dhammayso hawsha, halkan ku soo noqo ama riix Hubi Xaaladda.",
    checkCpaStatusBtn: "Hubi in la Xaqiijiyay",
    checkingCpaStatus: "Waa la hubinayaa...",
    cpaNotConfirmedYet: "Weli lama xaqiijin dhammaystirkaaga. Hubi inaad shuruudaha dhammaysay VPN la'aan oo waxyar kadib mar kale hubi.",
    cpaCreditedTitle: "Toos Loo Xaqiijiyay & La Shubay!",
  },
  offerwall: {
    earnMore: "Kasbo Wax Badan",
    chooseOfferwall: "Dooro Offerwall",
    chooseDesc: "Hoosta ka dooro shirkad si aad u bilowdo kasbashada.",
    earnedLabel: (c) => `La helay: ${c}`,
    completedLabel: (n) => `${n} dhammaaday`,
    vpnDetectedTitle: "VPN ama Proxy La Ogaaday",
    vpnDetectedDesc: "Fadlan dami VPN ama proxy, kadibna riix Isku day mar kale.",
    partnersTitle: "Shirkadaha Offerwall",
    activityTitle: "Dhaqdhaqaaqayga Dalabyada",
    partnersSub: "Dhammaystir dalabyada shirkadaha la aamini karo oo hel abaalmarin.",
    activitySub: "La soco dhammaystirka iyo abaalmarinnada sugaya.",
    activityBtn: "Dhaqdhaqaaqa",
    partnersBtn: "Shirkadaha",
    showingCategory: (c) => `Waxaa muuqda qaybta: ${c}`,
    showAll: "Muuji Dhammaan",
    reportTitle: "Ka Warbixi Abaalmarin Maqan",
    reportDesc: "Ku qor taariikhda iyo heerka aad dhammaysay (ugu yaraan 10 xaraf).",
    reportPlaceholder: "Sharax tallaabada ama heerka aad dhammaysay...",
    submitting: "Waa la dirayaa...",
    submitReview: "Dir Hubinta",
    reloadTitle: "Dib u rar",
    openBrowserTitle: "Ka fur Browser",
    connectingTo: (n) => `Waxaa lagu xirmayaa ${n}...`,
    authReqMsg: (bot) => `Fadlan Payvora ka fur @${bot} kahor intaadan furin offerwalls-ka.`,
    historyUnavailTitle: "Taariikhdu Ma Diyaarsana",
    historyUnavailMsg: "Lama soo rari karin dhaqdhaqaaqaaga.",
    ticketSubmittedTitle: "Tikidhka Taageerada Waa La Diray",
    ticketSubmittedMsg: (bot) => `Kooxdeennu waxay heshay codsigaaga. Waxaad ku heli doontaa jawaab @${bot} marka la eego.`,
    couldNotSubmitTitle: "Lama Diri Karin",
    tryAgainMsg: "Fadlan isku day mar kale.",
    trustedPartner: "Shirkad La Aamini Karo",
    comingSoon: "Dhawaan Soo Socda",
    openBtn: "Fur",
    soonBtn: "Dhawaan",
    noMatchTitle: "Shirkado U Dhigma Lama Helin",
    noPartnersTitle: "Shirkado Diyaar Ah Ma Jiraan",
    noMatchDesc: "Ma jiraan shirkado ku habboon shaandhada la doortay.",
    noPartnersDesc: "Shirkadaha si ku meel gaar ah ayaa loo qariyay. Dib u eeg dhowaan.",
    showAllPartners: "Muuji Dhammaan",
    noActivityTitle: "Weli Dhaqdhaqaaq Ma Jiro",
    noActivityDesc: "Fur mid ka mid ah shirkadaha si aad u qabato ciyaaro ama sahanno.",
    partnerCompletions: "Dhammaystirka Shirkadaha",
    offerProgress: "Horumarka Dalabyada",
    rewardTickets: "Tikidhyada Abaalmarinta",
    missingRewardBtn: "Abaalmarin Maqan?",
    replyPrefix: "Jawaab:",
    partnerFallbackDesc: "Dhammaystir dalabyada oo hel abaalmarino.",
    partnerFallbackHighlight: "Abaalmarino La Xaqiijiyay",
    partnerFallbackRegion: "Caalami",
    partnerCopy: {
      cpagrip: { description: "Dhammaystir dalabyo, rakib apps iyo sahanno.", highlight: "Dalabyo Toos ah", region: "Caalami" },
      mylead: { description: "Rakib apps, buuxi sahanno iyo wax ka badan.", highlight: "Abaalmarin Sare", region: "Dalabyo Caalami ah" },
      ayet: { description: "Ciyaar ciyaaro, qabo hawlo oo kasbo.", highlight: "Dalabyada Ugu Fiican", region: "Adduunka Oo Dhan" },
      lootably: { description: "Rakib apps, ciyaar ciyaaro oo hel lacag.", highlight: "Abaalmarino Sare", region: "Caalami" },
      torox: { description: "Dhammaystir dalabyada oo kordhi dakhligaaga.", highlight: "Dalabyo Gaar ah", region: "Caalami" },
      adgate: { description: "Qabo dalabyada oo hel abaalmarino.", highlight: "Abaalmarino Fiican", region: "Caalami" },
      cpx: { description: "Ka jawaab sahanno lacag degdeg ah leh.", highlight: "Bixin Degdeg ah", region: "Caalami" },
      tapjoy: { description: "Ciyaar ciyaaraha caanka ah oo hel Coins.", highlight: "Hawlaha Ciyaaraha", region: "Caalami" },
    },
    statusLabels: {
      completed: "Dhammaaday",
      credited: "Dhammaaday",
      resolved: "La xaliyay",
      pending: "Sugaya",
      investigating: "Baaritaan",
      open: "Furan",
      reversed: "La celiyay",
      failed: "Fashilmay",
      rejected: "La diiday",
      started: "Bilowday",
    },
  },
  wallet: {
    payvoraBalance: "Haraaga Payvora",
    suspended: "Akoonka Waa La Hakiyay",
    verifiedPayout: "Akoon Lacag-bixineed La Xaqiijiyay",
    withdrawFunds: "La Bax Lacag",
    historyTab: (n) => `Taariikhda (${n})`,
    pausedTitle: "Lacag-labixidda Waa La Hakiyay",
    maintDefault: "Nidaamka waxaa ku socda dayactir qorshaysan.",
    pausedDefault: "Maamulku wuxuu si ku meel gaar ah u hakiyay codsiyada lacag-labixidda.",
    selectMethod: "Dooro Habka Lacag-bixinta",
    minBadge: (u) => `Ugu yaraan $${u}`,
    noMethods: "Habab lacag-bixin ah hadda ma furna. La xiriir taageerada.",
    stablecoin: "Stablecoin",
    methodDesc: {
      usdt: "Lacag-bixin toos ah USDT TRC20 jeebkaaga",
      usdt_bep20: "Lacag-bixin toos ah USDT BNB Smart Chain",
      trx: "Lacag-bixin toos ah TRX jeebkaaga TRON",
    },
    amountLabel: "Qaddarka Lacag-labixidda ($)",
    maxBtn: "UGUBADAN",
    addressLabels: {
      usdt: "Ciwaanka USDT (TRC20)",
      usdt_bep20: "Ciwaanka USDT (BEP20 / BSC)",
      trx: "Ciwaanka Jeebka TRON (TRX)",
    },
    processing: "Waa la farsamaynayaa...",
    pausedBtn: "Lacag-labixidda La Hakiyay",
    requestPayout: "Codso Lacag-bixin",
    txHistory: "Taariikhda Dhaqdhaqaaqa",
    loadingHistory: "Waa la soo dejinayaa...",
    noTxYet: "Weli wax dhaqdhaqaaq ah ma jiro. Qabo dalabyo si aad u bilowdo!",
    advRefComm: "Komishanka Xayaysiiyaha La Casuumay",
    advRefRev: "Celinta Komishanka Xayaysiiyaha",
    showMore: (n) => `Muuji Wax Badan (${n} haray)`,
    securityNotice: (u, c) => `Dhammaan lacag-bixinnada waxaa la hubiyaa 24 saac gudahood. Ugu yaraan waa $${u} (${c}).`,
    errAddressEmpty: "Fadlan geli ciwaanka jeebkaaga.",
    errTrc20: "Fadlan geli ciwaan TRON (TRC20 / TRX) sax ah oo ka bilaabma 'T' (34 xaraf).",
    errBep20: "Fadlan geli ciwaan BNB Smart Chain (BEP20) sax ah oo ka bilaabma '0x' (42 xaraf).",
    authReqMsg: (bot) => `Fadlan ka soo fur Payvora @${bot} si aad u dirto codsi lacag-labixid.`,
    selectMethodTitle: "Dooro Habka",
    selectMethodMsg: "Fadlan dooro habka lacag-bixinta.",
    minAmountTitle: "Qaddarka Ugu Yar",
    minAmountMsg: (u) => `Qaddarka ugu yar ee lala bixi karo waa $${u}.`,
    insuffTitle: "Haraagu Kuma Filna",
    insuffMsg: (u) => `Haraagaagu waa $${u}. Fadlan geli qaddar sax ah.`,
    invalidAddrTitle: "Ciwaan Khaldan",
    wdSubmittedTitle: "Lacag-labixidda Waa La Diray!",
    wdSubmittedMsg: (u, m) => `Codsigaaga $${u} ee ${m} waa la gudbiyay waxaana loo diray hubinta.`,
    wdFailedTitle: "Lacag-labixidda Way Fashilantay",
    wdFailedMsg: "Lama diri karin codsiga. Hubi haraagaaga iyo ciwaanka.",
    statusLabels: {
      pending: "Sugaya",
      processing: "Socda",
      completed: "Dhammaaday",
      approved: "La ansixiyay",
      paid: "La bixiyay",
      rejected: "La diiday",
      reversed: "La celiyay",
      failed: "Fashilmay",
    },
  },
  referrals: {
    inviteTitle: "Casuun Asxaabta & Kasbo",
    inviteDesc: (w) => `Ka hel ${w}% faa'iidada Payvora—isla markaaba Coins ahaan laguu siiyo—markasta oo asxaabta aad casuunto ay dhameeyaan hawl ama dalab.`,
    invitePausedDesc: "Gunnada casuumadda si ku meel gaar ah ayaa loo hakiyay.",
    inviteFriendsBtn: "Casuun Asxaab",
    copyLinkBtn: "Koobi Linki",
    friendsInvited: "Asxaabta La Casuumay",
    offerwallCommission: "Dakhliga Casuumadda",
    myReferralsTitle: (n) => `Dadka Aan Casuumay (${n})`,
    loadingReferrals: "Waa la soo rarayo...",
    noReferralsYet: "Weli qofna maadan casuumin. La wadaag linkigaaga si aad u bilowdo!",
    joinedDate: (d) => `Ku biiray ${d}`,
    showMore: (n) => `Muuji Wax Badan (${n} haray)`,
    shareMessage: "Igu soo biir Payvora oo ka kasbo lacag dhab ah adigoo qabanaya dalabyo iyo sahanno fudud!",
    earnedFromFriend: "Laga helay",
    accruingRemainder: (coins) => `Keyd soo socda: ${coins} Coins (waxaa laguugu shubaa markay gaarto 0.1 Coins)`,
    pendingAdvBonus: (coins) => `Gunnada xayeysiinta ee sugaysa: +${coins}`,
  },
  profile: {
    memberFallback: "Xubin Payvora",
    tgIdPrefix: "Aqoonsiga Telegram:",
    notConnected: "Kuma Xirna",
    active: "Firfircoon",
    suspended: "La Hakiyay",
    channelVerified: "Kanaalka La Xaqiijiyay",
    verificationPending: "Xaqiijin Sugaya",
    accountId: "Aqoonsiga Akoonka",
    walletBalance: "Haraaga Jeebka",
    languageTitle: "Luqadda App-ka & Bot-ka",
    languageSubtitle: "Si toos ah ayay ula shaqaysaa Bot-ka",
    languageSyncedHint: (bot) => `Waxay khusaysaa Mini App & @${bot}`,
    languageSavedMsg: (lbl) => `Luqadda waxaa loo beddelay ${lbl}`,
    inviteTitle: "Casuun Asxaabta & Kasbo",
    inviteSubActive: (p) => `Hel ${p}% faa'iidada Coins ahaan`,
    inviteSubPaused: "Cusboonaysiinta & taariikhda casuumadda",
    wdHistoryTitle: "Taariikhda Lacag-labixidda",
    wdHistorySub: "Arag dhaqdhaqaaqyada iyo rasiidyada",
    communityTitle: "Ku Biir Bulshada Telegram",
    communitySub: "Hel wararkii ugu dambeeyay & gunnooyin",
    alertsTitle: "Ogeysiisyada Bot-ka",
    alertsSub: (bot) => `Maamul ogeysiisyada @${bot}`,
    supportTitle: "Caawimaad & Taageero",
    supportSub: "Fariin gaar ah u dir maamulka",
  },
  support: {
    title: "Caawimaad & Taageero",
    subtitle: "U dir fariin gaar ah maamulka Payvora. Kaliya maamulayaasha ayaa akhrin kara.",
    confidentialInbox: "Sanduuq sir ah oo maamulka u gaar ah",
    sentTitle: "Fariinta Waa Loo Diray Maamulka",
    sentDesc: (bot) => `Codsigaaga waa la kaydiyay. Jawaabta maamulka halkan iyo @${bot} ayay ka soo bixi doontaa.`,
    reference: "Tixraac",
    sendAnother: "Dir Mid Kale",
    backToProfile: "Ku noqo Akoonka",
    topic: "Mawduuca",
    topics: { general: "Guud", tasks: "Hawlo", offers: "Dalabyo", withdrawal: "Lacag-labixid", account: "Akoon", bug: "Cilad" },
    subject: "Cinwaanka",
    subjectPlaceholder: "Soo koobid arrintaada...",
    message: "Fariinta",
    messagePlaceholder: "Halkan ku qor fariintaada (magaca hawsha, ciwaanka jeebka, ama faahfaahin)...",
    sending: "Waa la dirayaa...",
    sendBtn: "U Dir Maamulka",
    myTickets: "Tikidhyadayda Taageerada",
    loadingTickets: "Waa la soo rarayo...",
    noTickets: "Weli wax tikidh ah ma dirin. Fariimaha aad dirto iyo jawaabaha halkan ayay ka muuqan doonaan.",
    adminReply: "Jawaabta Maamulka",
    errSubjectMin: "Fadlan geli cinwaan gaaban (ugu yaraan 3 xaraf).",
    errMessageMin: "Fadlan geli fariin cad (ugu yaraan 5 xaraf).",
    errSendFailed: "Dirista fariinta way fashilantay. Isku day mar kale.",
    unableToSendTitle: "Lama Diri Karin",
    statusLabels: { open: "Furan", in_progress: "Socda", resolved: "La Xaliyay", closed: "Xiran" },
  },
  suspension: {
    titlePrefix: "Akoonka",
    titleSuspendedHighlight: "Waa La Xannibay",
    titleReviewPrefix: "Akoonka",
    titleReviewHighlight: "Baaritaan Ku Jira",
    subtitleTemporary: "Akoonkaaga Payvora si ku meel gaar ah ayaa loo xannibay sababo la xiriira ku xadgudubka shuruucda.",
    subtitlePermanent: "Akoonkaaga Payvora si joogto ah ayaa loo xannibay sababo la xiriira ku xadgudubka shuruucda.",
    subtitleUnderReview: "Akoonkaaga Payvora waxaa hadda ku socda baaritaan amni oo ay wadaan kooxda hubinta.",
    detailsHeading: "Faahfaahinta Xannibaadda",
    reviewHeading: "Faahfaahinta Baaritaanka",
    statusLabel: "Xaaladda",
    statusSuspended: "La Xannibay",
    statusPermanent: "Si Joogto Ah Loo Xannibay",
    statusUnderReview: "Baaritaan Ku Jira",
    reasonLabel: "Sababta",
    typeLabel: "Nooca Xannibaadda",
    typeTemporary: "Ku Meel Gaar (Temporary)",
    typePermanent: "Joogto (Permanent)",
    typeUnderReview: "Baaritaan Ku Jira",
    durationLabel: "Muddada",
    reviewDateLabel: "Taariikhda Dib-u-eegista",
    untilPrefix: (d) => `Ilaa ${d}`,
    daysRemaining: (d) => `${d} Maalmood`,
    lessThanDay: "In ka yar 24 saac",
    pendingReviewTiming: "Dib-u-eegis Sugaya",
    appealEligibilityLabel: "Codsi Dib-u-eegis",
    appealEligibleValue: "Waa La Codsankaraa",
    appealClosedValue: "Go'aan Kama Dambays Ah · Lama Codsankaro",
    reviewStatusLabel: "Xaaladda Codsiga",
    reviewStatusPending: "Sugaya Baaritaanka Amniga",
    reviewStatusSubmitted: "La Gudbiyay · Baaritaan Ku Jira",
    reviewStatusInProgress: "Baaritaan Ayaa Ku Socda",
    reviewStatusReplied: "Maamulka Wuu Ka Jawaabay",
    caseIdLabel: "Case ID",
    needHelpTitle: "Caawimaad Ma U Baahan Tahay?",
    needHelpTemporary: "Haddii aad aaminsan tahay in tallaabadaan khalad lagu qaaday, fadlan la xiriir taageerada adigoo adeegsanaya Case ID-gaaga si dib loogu eego.",
    needHelpPermanentAppeal: "Haddii aad aaminsan tahay in go'aankan joogtada ah khalad ku dhacay, waxaad codsan kartaa dib-u-eegis adigoo la xiriiraya taageerada.",
    needHelpPermanentClosed: "Go'aankan joogtada ah waa mid kama dambays ah mana laha codsi dib-u-eegis.",
    needHelpUnderReview: "Kooxda hubinta ayaa gacanta ku haysa kiiskaaga. Hoos ka eeg xaaladda codsigaaga iyo jawaabaha maamulka.",
    contactSupportBtn: "La Xiriir Taageerada",
    viewDetailsBtn: "Eeg Faahfaahinta Xannibaadda",
    securityFooter: "Amniga Akoonka Payvora",
    supportSheetTitle: "La Xiriir Taageerada",
    supportSheetSubtitle: (c) => `U dir codsi dib-u-eegis ama fariin kooxda taageerada adigoo tixraacaya Kiiska #${c}.`,
    appealDisabledTitle: "Codsiyada Dib-u-eegista Waa Xiran Yihiin",
    appealDisabledDesc: "Xannibaaddan joogtada ah waa go'aan kama dambays ah mana aqbasho codsiyo cusub.",
    appealSubjectDefault: (c) => `Codsi Dib-u-eegis - Kiis #${c}`,
    subjectLabel: "Cinwaanka",
    messageLabel: "Fariintaada / Codsigaaga",
    messagePlaceholder: "Si cad u sharax sababta aad u codsanayso in akoonkaaga dib loo eego...",
    sendAppealBtn: "Gudbi Codsiga",
    sendingAppeal: "Waa la dirayaa...",
    appealSubmittedTitle: "Codsiga Waa La Gudbiyay",
    appealSubmittedDesc: (ref) => `Codsigaaga (${ref}) waxaa loo gudbiyay kooxda taageerada si ay u eegaan.`,
    yourRequests: "Codsiyadaada Dib-u-eegista",
    noRequestsYet: "Weli wax codsi ah looma gudbin kiiskan.",
    adminReplyLabel: "Jawaabta Maamulka",
    refreshStatusBtn: "Cusboonaysii Xaaladda",
    checkingStatus: "Waa la hubinayaa...",
    statusStillRestricted: "Akoonkaagu weli wuxuu ku jiraa xannibaadda ama baaritaanka.",
    modalDetailsTitle: "Faahfaahinta Buuxda ee Xannibaadda",
    restrictedOnLabel: "La Xannibay",
    scheduledLiftLabel: "Dhammaadka / Dib-u-eegista",
    moderationNoteLabel: "Qoraalka Maamulka",
    defaultNote: "Akoonka waxaa loo xannibay hubin amni ama ku xadgudubka shuruucda isticmaalka.",
    restrictedFeaturesTitle: "Adeegyada Xanniban",
    restrictedFeaturesDesc: "Hawlaha, dalabyada, gunnada maalinlaha ah iyo lacag-labixidda waa la hakiyay ilaa kiiskani dhammaado.",
    closeBtn: "Xir",
  },
};

const ar: AppTranslations = {
  common: {
    back: "رجوع",
    cancel: "إلغاء",
    ok: "حسناً",
    retry: "إعادة المحاولة",
    refresh: "تحديث",
    loading: "جارٍ التحميل...",
    copy: "نسخ",
    copied: "تم النسخ!",
    earned: "الأرباح",
    completed: "مكتمل",
    pending: "قيد الانتظار",
    reasonPrefix: "السبب:",
  },
  splash: {
    tagline: "اربح · العب · اسحب",
    connectingTelegram: "جارٍ الاتصال بتيليجرام",
    verifyingSession: "جارٍ التحقق من الجلسة",
    syncingWallet: "جارٍ مزامنة المحفظة",
    ready: "جاهز",
    slowNetwork: "الاتصال بطيء، ما زال التحقق جارياً...",
    retryConnection: "إعادة الاتصال",
    securedViaTelegram: "محمي عبر تيليجرام",
  },
  gates: {
    vpnTitle: "قيود أمنية",
    vpnBody: "تم رفض الوصول بسبب اكتشاف VPN أو Proxy. يُرجى إيقاف VPN وإعادة فتح التطبيق.",
    authFailedTitle: "فشل التحقق",
    openAppTitle: "تطبيق Payvora على تيليجرام",
    openAppBody: "افتح التطبيق من البوت الرسمي على تيليجرام لربط حسابك بأمان.",
    retryVerification: "إعادة التحقق",
    verifying: "جارٍ التحقق...",
    openInBot: (bot) => `فتح في @${bot}`,
    authRequired: "مطلوب تسجيل الدخول",
    restartFromBot: (err, bot) => `${err}. يُرجى إعادة التشغيل من @${bot}.`,
    joinChannelTitle: "انضم للقناة الرسمية",
    joinChannelBody: "لتفعيل محفظة Payvora وكسب المكافآت وتلقي تحديثات السحب، يُرجى الانضمام أولاً إلى قناتنا الرسمية على تيليجرام.",
    joinHandle: (h) => `انضم إلى @${h}`,
    step1Desc: "اضغط انضمام أدناه، اشترك في القناة، ثم عُد هنا",
    verifyMembership: "التحقق من الاشتراك",
    step2Desc: "فحص فوري من الخادم يفعّل حسابك",
    verifyingMembership: "جارٍ التحقق من الاشتراك...",
    verifyContinue: "تحقق وتابع",
    verifiedFooter: "تم التحقق عبر خادم Telegram Bot API",
    notConfirmedErr: (h) => `لم يتم تأكيد الاشتراك في @${h} بعد. اضغط انضمام إلى @${h} واشترك ثم اضغط تحقق وتابع.`,
  },
  nav: {
    home: "الرئيسية",
    offers: "العروض",
    tasks: "المهام",
    wallet: "المحفظة",
    profile: "حسابي",
    telegramMember: "عضو تيليجرام",
    memberFallback: "عضو Payvora",
    openInboxUnread: (c) => `فتح الإشعارات (${c} غير مقروء)`,
    openInbox: "فتح صندوق الإشعارات",
  },
  alerts: {
    title: "الإشعارات",
    unreadLabel: (c) => `${c} إشعار غير مقروء`,
    syncedWithBot: (bot) => `متزامن مع @${bot}`,
    inbox: "الوارد",
    preferences: "التفضيلات",
    markAllRead: "تحديد الكل كمقروء",
    loading: "جارٍ تحميل الإشعارات...",
    emptyTitle: "لا توجد إشعارات بعد",
    emptyDesc: "ستظهر هنا موافقات المهام ومكافآت الإحالة وتحديثات السحب وردود الدعم.",
    unreadTag: "غير مقروء",
    justNow: "الآن",
    minsAgo: (m) => `منذ ${m} د`,
    hoursAgo: (h) => `منذ ${h} س`,
    catReferral: "إحالة",
    catTask: "مهمة",
    catOffer: "عرض",
    catSystem: "النظام",
    prefsInfo: (bot) => `تصل الإشعارات داخل هذا الصندوق ومباشرة في محادثة @${bot}.`,
    prefTgTitle: "تنبيهات محادثة البوت",
    prefTgDesc: (bot) => `استلم جميع الإشعارات مباشرة داخل @${bot}`,
    prefRefTitle: "تنبيهات الإحالة",
    prefRefDesc: "إشعار عند انضمام صديق أو ربح عمولة",
    prefTaskTitle: "تنبيهات المهام",
    prefTaskDesc: "إشعارات المهام الجديدة والمراجعة والموافقة",
    prefOfferTitle: "تنبيهات العروض والاستطلاعات",
    prefOfferDesc: "إشعار فوري عند إضافة أرباح العروض",
    openBotChat: (bot) => `فتح محادثة @${bot}`,
  },
  dashboard: {
    maintenanceDefault: "يخضع Payvora لصيانة مجدولة. السحوبات متوقفة مؤقتاً.",
    availableBalance: "الرصيد المتاح",
    offers: "العروض",
    tasks: "المهام",
    withdraw: "سحب",
    friends: "الأصدقاء",
    dailyCheckIn: "الحضور اليومي",
    coinSingular: "عملة",
    coinPlural: "عملات",
    dailySubActive: (pts) => `احصل على +${pts} عملة كل 24 ساعة`,
    dailySubPaused: "مكافأة الحضور اليومي متوقفة مؤقتاً",
    claim: "استلام",
    claiming: "جارٍ الاستلام...",
    claimed: "تم الاستلام",
    paused: "متوقف",
    authReqTitle: "مطلوب المصادقة",
    authReqMsg: (bot) => `افتح Payvora عبر @${bot} لتوثيق جلستك قبل استلام المكافآت.`,
    dailySuccessTitle: "تم استلام المكافأة اليومية!",
    dailySuccessMsg: (pts, unit) => `تمت إضافة +${pts} ${unit} مباشرة إلى رصيد محفظتك.`,
    dailyAlreadyMsg: "تم استلام المكافأة اليومية اليوم بالفعل.",
    sessionExpiredTitle: "انتهت الجلسة",
    sessionExpiredMsg: (bot) => `انتهت صلاحية جلسة تيليجرام. يُرجى إعادة فتح التطبيق من @${bot}.`,
    dailyErrMsg: "تعذر استلام المكافأة الآن. حاول لاحقاً.",
    partnerOfferwalls: "شركاء العروض",
    viewPartners: "عرض الشركاء",
    surveysBadge: "استطلاعات",
    paidSurveys: "استطلاعات مدفوعة",
    paidSurveysDesc: "أجب عن الاستطلاعات واربح",
    openSurveyWalls: "فتح الاستطلاعات",
    gamesAppsBadge: "ألعاب وتطبيقات",
    offerPartners: "شركاء العروض",
    offerPartnersDesc: "مهام ألعاب MyLead والشركاء",
    openOfferwalls: "فتح جدران العروض",
    approvedTasks: "المهام المقبولة",
    pendingReview: "قيد المراجعة",
    inviteTitle: "ادعُ الأصدقاء واربح",
    inviteBonus: (pct) => `اربح ${pct}% من أرباح Payvora بعملة Coins!`,
    inviteFallback: "شارك رابط الدعوة وتابع إحالاتك",
    inviteNow: "ادعُ الآن",
  },
  tasks: {
    tabs: { All: "الكل", Social: "تواصل", Reviews: "تقييمات", Apps: "تطبيقات", "Sign Up": "تسجيل", Other: "أخرى" },
    searchPlaceholder: "ابحث عن المهام بالعنوان أو الفئة...",
    searchAria: "البحث عن المهام المتاحة",
    clearSearch: "مسح البحث",
    heroTitleLine1: "أنجز المهام",
    heroTitleLine2: "واربح أكثر!",
    heroSubtitle: "اشترك في القنوات وأنجز المهام البسيطة.",
    viewTasks: "عرض المهام",
    taskStats: "إحصائيات المهام",
    myCompleted: "مهامي المكتملة",
    availableTasks: "المهام المتاحة",
    statCompleted: "المكتملة",
    statEarned: "أرباح المهام",
    statInReview: "قيد المراجعة",
    tabAvailable: (n) => `متاح (${n})`,
    tabPending: (n) => `قيد المراجعة (${n})`,
    tabCompleted: (n) => `مكتمل (${n})`,
    tabDeclined: (n) => `مرفوض (${n})`,
    declinedAlertTitle: (n) => `${n} مهام مرفوضة قابلة لإعادة الإرسال`,
    declinedAlertSub: "اضغط لمراجعة السبب ورفع إثبات جديد",
    loading: "جارٍ تحميل المهام...",
    noMatch: "لا توجد مهام مطابقة لبحثك.",
    resetFilters: "إعادة ضبط الفلاتر",
    allCaughtUp: "أنجزت كل شيء!",
    allCaughtUpDesc: "تم إرسال جميع المهام المتاحة حالياً. تابع حالتها في قيد المراجعة أو المكتملة.",
    viewPendingBtn: (n) => `عرض ${n} قيد المراجعة`,
    resubmitDeclinedBtn: (n) => `إعادة إرسال ${n} مرفوضة`,
    noActiveTasks: "لا توجد مهام نشطة حالياً. تحقق مجدداً قريباً!",
    instant: "فوري",
    declinedResubmit: "مرفوض · أعد الإرسال",
    tapUploadProof: "اضغط لرفع إثبات محدث",
    slotsLeft: (a, t) => `${a}/${t} مقعد متبقٍ`,
    inReviewCount: (n) => `${n} قيد المراجعة`,
    awaitingReview: (n) => `${n} مهام بانتظار المراجعة`,
    pendingAmount: (c) => `+${c} معلق`,
    noPendingTitle: "لا توجد مهام قيد المراجعة",
    noPendingDesc: "ستظهر المهام التي ترسلها هنا بانتظار التحقق.",
    submittedOn: (d) => `أُرسلت في ${d}`,
    pendingReviewBadge: "قيد المراجعة",
    completedCountLabel: (n) => `${n} مهام مكتملة`,
    totalEarnedLabel: (c) => `إجمالي الأرباح: +${c}`,
    noCompletedTitle: "لا توجد مهام مكتملة بعد",
    noCompletedDesc: "أكمل المهام المتاحة لربح المكافآت مباشرة في محفظتك.",
    approvedBadge: "مقبول",
    completedOn: (d) => `اكتملت في ${d}`,
    declinedBadge: "مرفوض",
    reviewedOn: (d) => `تمت المراجعة ${d}`,
    tapFixResubmit: "اضغط للإصلاح وإعادة الإرسال",
    maxAttemptsReached: (m) => `تم الوصول للحد الأقصى للمحاولات (${m})`,
    noLongerAccepting: "المهمة لم تعد تستقبل طلبات",
  },
  taskDetails: {
    backToTasks: "العودة للمهام",
    loadingDetails: "جارٍ تحميل تفاصيل المهمة...",
    unavailableTitle: "المهمة غير متاحة",
    unavailableDesc: "تعذر العثور على المهمة أو لم تعد نشطة.",
    instantVerify: "تحقق فوري",
    slotsLeft: (r, m) => `${r}/${m} مقعد متبقٍ`,
    inReview: (n) => `${n} قيد المراجعة`,
    minSuffix: (m) => `~${m} د`,
    instructions: "التعليمات",
    autoStep1: 'اضغط "فتح القناة / المجموعة" أدناه وانضم بهذا الحساب.',
    autoStep2: 'عُد هنا واضغط "تحقق واستلم" للتحقق الفوري التلقائي.',
    autoStep3: "تُضاف مكافأتك فوراً إلى محفظتك — بدون لقطة شاشة.",
    manualStep1: "افتح رابط المهمة واتبع المتطلبات بدقة.",
    manualStep2: "التقط لقطة شاشة واضحة تُظهر إتمام المهمة.",
    manualStep3: "ارفع لقطة الشاشة أدناه للتحقق والمراجعة.",
    openChannelGroup: "فتح القناة / المجموعة",
    openTaskLink: "فتح رابط المهمة",
    verifiedCredited: "تم التحقق والإيداع!",
    proofSubmitted: "تم إرسال الإثبات!",
    autoCreditedDesc: (c) => `تمت إضافة +${c} مباشرة إلى رصيد محفظتك.`,
    manualSubmittedDesc: "تم استلام إثباتك ونقله إلى قيد المراجعة.",
    completedEarned: (c) => `مكتمل · +${c} مكتسب`,
    pendingReviewTitle: (c) => `قيد المراجعة · +${c}`,
    submissionDeclined: "تم رفض الإرسال",
    submittedOnNote: (d, n) => `تاريخ الإرسال ${d}.${n ? ` ملاحظة: ${n}` : ""}`,
    maxAttemptsDesc: (m) => `تم بلوغ الحد الأقصى لمحاولات إعادة الإرسال (${m}).`,
    noSlotsResubmitDesc: "إعادة الإرسال غير متاحة لعدم وجود مقاعد مفتوحة.",
    browseAvailable: "تصفح المهام المتاحة",
    slotsReservedMsg: (p) => `جميع المقاعد المتبقية (${p}) محجوزة حالياً لمراجعات قائمة.`,
    slotsFilledMsg: "اكتملت جميع المقاعد المتاحة لهذه المهمة.",
    prevDeclined: "رُفض الإرسال السابق",
    attemptOf: (c, m) => `المحاولة ${c} من ${m}`,
    fixIssueHint: "أصلح الملاحظة المذكورة أعلاه وأرسل إثباتاً محدثاً.",
    verifyingMembership: "جارٍ التحقق من العضوية...",
    verifyAndClaim: (c) => `تحقق واستلم +${c}`,
    yourTgUsername: "معرّف تيليجرام الخاص بك",
    screenshotProof: "لقطة شاشة الإثبات",
    tapSelectShot: "اضغط لاختيار صورة",
    fileFormatHint: "PNG, JPG, WebP حتى 5MB",
    submitting: "جارٍ الإرسال...",
    resubmitBtn: "إعادة إرسال الإثبات",
    submitBtn: "إرسال للتحقق",
    errValidImage: "يُرجى رفع صورة صالحة (PNG, JPG, JPEG, WebP).",
    errImageSize: "يجب أن يكون حجم الصورة أقل من 5 ميجابايت.",
    errReopenTg: "مطلوب مصادقة. أعد فتح Payvora من داخل تيليجرام.",
    errInactive: "هذه المهمة لم تعد تستقبل طلبات.",
    errCannotResubmit: "لا يمكن إعادة إرسال هذا الطلب.",
    errEnterUsername: "يُرجى إدخال اسم مستخدم تيليجرام.",
    errAttachProof: "يُرجى إرفاق لقطة شاشة كإثبات.",
    errSubmitFailed: "فشل الإرسال. حاول مرة أخرى.",
    errVerifyFailed: "فشل التحقق. تأكد من انضمامك للقناة ثم حاول مجدداً.",
    optimizingProof: "جارٍ تحسين الصورة...",
    uploadingProof: "جارٍ رفع الإثبات...",
    verifyingProof: "جارٍ التأمين والإرسال...",
  },
  offerwall: {
    earnMore: "اربح أكثر",
    chooseOfferwall: "اختر منصة عروض",
    chooseDesc: "اختر شريكاً أدناه لبدء كسب المكافآت.",
    earnedLabel: (c) => `الأرباح: ${c}`,
    completedLabel: (n) => `${n} مكتمل`,
    vpnDetectedTitle: "تم اكتشاف VPN أو Proxy",
    vpnDetectedDesc: "يُرجى إيقاف VPN ثم الضغط على إعادة المحاولة.",
    partnersTitle: "شركاء العروض",
    activityTitle: "سجل عروضي",
    partnersSub: "أكمل العروض من شركائنا الموثوقين واربح.",
    activitySub: "تتبع العروض المكتملة والمكافآت المعلقة.",
    activityBtn: "النشاط",
    partnersBtn: "الشركاء",
    showingCategory: (c) => `عرض الشركاء لفئة: ${c}`,
    showAll: "عرض الكل",
    reportTitle: "الإبلاغ عن مكافأة مفقودة",
    reportDesc: "اذكر التاريخ والمستوى المكتمل (10 أحرف على الأقل).",
    reportPlaceholder: "اشرح الخطوة أو المستوى الذي أكملته...",
    submitting: "جارٍ الإرسال...",
    submitReview: "إرسال للمراجعة",
    reloadTitle: "إعادة تحميل",
    openBrowserTitle: "فتح في المتصفح",
    connectingTo: (n) => `جارٍ الاتصال بـ ${n}...`,
    authReqMsg: (bot) => `افتح Payvora عبر @${bot} قبل فتح عروض الشركاء.`,
    historyUnavailTitle: "السجل غير متاح",
    historyUnavailMsg: "تعذر تحميل سجل عروضك.",
    ticketSubmittedTitle: "تم إرسال تذكرة الدعم",
    ticketSubmittedMsg: (bot) => `تلقى فريقنا طلبك. ستصلك رسالة عبر @${bot} بعد المراجعة.`,
    couldNotSubmitTitle: "تعذر الإرسال",
    tryAgainMsg: "يُرجى المحاولة مجدداً.",
    trustedPartner: "شريك موثوق",
    comingSoon: "قريباً",
    openBtn: "فتح",
    soonBtn: "قريباً",
    noMatchTitle: "لا يوجد شركاء مطابقون",
    noPartnersTitle: "لا يوجد شركاء متاحون",
    noMatchDesc: "لم يطابق أي شريك الفلتر المحدد.",
    noPartnersDesc: "عروض الشركاء مخفية مؤقتاً من الإدارة.",
    showAllPartners: "عرض كل الشركاء",
    noActivityTitle: "لا يوجد نشاط بعد",
    noActivityDesc: "افتح أي شريك لإكمال الألعاب أو التطبيقات أو الاستطلاعات.",
    partnerCompletions: "إنجازات الشركاء",
    offerProgress: "تقدم العروض",
    rewardTickets: "تذاكر المكافآت",
    missingRewardBtn: "مكافأة مفقودة؟",
    replyPrefix: "الرد:",
    partnerFallbackDesc: "أكمل العروض واربح المكافآت.",
    partnerFallbackHighlight: "مكافآت موثوقة",
    partnerFallbackRegion: "عالمي",
    partnerCopy: {
      cpagrip: { description: "أكمل العروض وتثبيت التطبيقات والاستطلاعات.", highlight: "عروض مباشرة", region: "عالمي" },
      mylead: { description: "ثبّت تطبيقات وأجب على استطلاعات.", highlight: "عوائد عالية", region: "عروض عالمية" },
      ayet: { description: "العب ألعاباً وأنجز مهاماً لتربح.", highlight: "أفضل العروض", region: "عالمي" },
      lootably: { description: "تطبيقات وألعاب بمكافآت فورية.", highlight: "مكافآت ممتازة", region: "عالمي" },
      torox: { description: "أكمل العروض وضاعف أرباحك.", highlight: "عروض حصرية", region: "عالمي" },
      adgate: { description: "أكمل العروض واكسب نقاطاً.", highlight: "مكافآت رائعة", region: "عالمي" },
      cpx: { description: "استطلاعات رأي برصيد فوري.", highlight: "إيداع فوري", region: "عالمي" },
      tapjoy: { description: "العب الألعاب المميزة واربح عملات.", highlight: "مهام ألعاب", region: "عالمي" },
    },
    statusLabels: {
      completed: "مكتمل",
      credited: "مكتمل",
      resolved: "محلول",
      pending: "معلق",
      investigating: "قيد التحقق",
      open: "مفتوح",
      reversed: "معكوس",
      failed: "فشل",
      rejected: "مرفوض",
      started: "بدأ",
    },
  },
  wallet: {
    payvoraBalance: "رصيد Payvora",
    suspended: "الحساب موقوف",
    verifiedPayout: "حساب سحب موثق",
    withdrawFunds: "سحب الأموال",
    historyTab: (n) => `السجل (${n})`,
    pausedTitle: "السحب متوقف مؤقتاً",
    maintDefault: "المنصة تخضع لصيانة مجدولة.",
    pausedDefault: "تم إيقاف طلبات السحب مؤقتاً من الإدارة.",
    selectMethod: "اختر وسيلة السحب",
    minBadge: (u) => `الحد الأدنى $${u}`,
    noMethods: "لا توجد وسائل سحب مفعلة حالياً.",
    stablecoin: "عملة مستقرة",
    methodDesc: {
      usdt: "سحب مباشر إلى محفظة USDT TRC20",
      usdt_bep20: "سحب مباشر على شبكة BNB Smart Chain",
      trx: "سحب مباشر إلى محفظة TRON TRX",
    },
    amountLabel: "مبلغ السحب ($)",
    maxBtn: "الكل",
    addressLabels: {
      usdt: "عنوان USDT (TRC20)",
      usdt_bep20: "عنوان USDT (BEP20 / BSC)",
      trx: "عنوان محفظة TRON (TRX)",
    },
    processing: "جارٍ التنفيذ...",
    pausedBtn: "السحب متوقف",
    requestPayout: "طلب السحب",
    txHistory: "سجل المعاملات",
    loadingHistory: "جارٍ التحميل...",
    noTxYet: "لا توجد معاملات بعد. أكمل العروض للبدء!",
    advRefComm: "عمولة إحالة معلن",
    advRefRev: "استرداد عمولة معلن",
    showMore: (n) => `عرض المزيد (${n} متبقٍ)`,
    securityNotice: (u, c) => `تتم مراجعة السحوبات يدوياً خلال 24 ساعة. الحد الأدنى $${u} (${c}).`,
    errAddressEmpty: "أدخل عنوان محفظة الاستلام.",
    errTrc20: "أدخل عنوان TRON (TRC20 / TRX) صحيح يبدأ بـ 'T' (34 حرفاً).",
    errBep20: "أدخل عنوان BEP20 صحيح يبدأ بـ '0x' (42 حرفاً).",
    authReqMsg: (bot) => `افتح Payvora عبر @${bot} لإرسال طلب السحب.`,
    selectMethodTitle: "اختر الوسيلة",
    selectMethodMsg: "اختر وسيلة دفع متاحة للسحب.",
    minAmountTitle: "الحد الأدنى",
    minAmountMsg: (u) => `الحد الأدنى للسحب هو $${u}.`,
    insuffTitle: "الرصيد غير كافٍ",
    insuffMsg: (u) => `رصيدك الحالي $${u}. أدخل مبلغاً صحيحاً.`,
    invalidAddrTitle: "عنوان غير صالح",
    wdSubmittedTitle: "تم إرسال طلب السحب!",
    wdSubmittedMsg: (u, m) => `تم إرسال سحب $${u} عبر ${m} وهو قيد المراجعة.`,
    wdFailedTitle: "فشل السحب",
    wdFailedMsg: "تعذر إرسال السحب. تحقق من الرصيد والعنوان.",
    statusLabels: { pending: "معلق", processing: "قيد المعالجة", completed: "مكتمل", approved: "موافق عليه", paid: "مدفوع", rejected: "مرفوض", reversed: "معكوس", failed: "فشل" },
  },
  referrals: {
    inviteTitle: "ادعُ الأصدقاء واربح",
    inviteDesc: (w) => `اربح ${w}% من أرباح Payvora — تُضاف فوراً بعملة Coins — كلما أكمل أصدقاؤك المهام أو العروض.`,
    invitePausedDesc: "عمولات الإحالة متوقفة مؤقتاً من الإدارة.",
    inviteFriendsBtn: "دعوة الأصدقاء",
    copyLinkBtn: "نسخ الرابط",
    friendsInvited: "الأصدقاء المدعوون",
    offerwallCommission: "أرباح الإحالات",
    myReferralsTitle: (n) => `إحالاتي (${n})`,
    loadingReferrals: "جارٍ التحميل...",
    noReferralsYet: "لا توجد إحالات بعد. شارك رابط الدعوة للبدء!",
    joinedDate: (d) => `انضم في ${d}`,
    showMore: (n) => `عرض المزيد (${n} متبقٍ)`,
    shareMessage: "انضم إليّ في Payvora واربح أموالاً حقيقية من العروض والاستطلاعات!",
    earnedFromFriend: "الأرباح",
    accruingRemainder: (coins) => `رصيد متراكم: ${coins} Coins (يُضاف عند 0.1 Coins)`,
    pendingAdvBonus: (coins) => `عمولة معلن قيد الانتظار: +${coins}`,
  },
  profile: {
    memberFallback: "عضو Payvora",
    tgIdPrefix: "معرّف تيليجرام:",
    notConnected: "غير متصل",
    active: "نشط",
    suspended: "موقوف",
    channelVerified: "القناة موثقة",
    verificationPending: "بانتظار التوثيق",
    accountId: "معرّف الحساب",
    walletBalance: "رصيد المحفظة",
    languageTitle: "لغة التطبيق والبوت",
    languageSubtitle: "تتم المزامنة تلقائياً مع البوت",
    languageSyncedHint: (bot) => `ينطبق على التطبيق و @${bot}`,
    languageSavedMsg: (lbl) => `تم تغيير اللغة إلى ${lbl}`,
    inviteTitle: "ادعُ الأصدقاء واربح",
    inviteSubActive: (p) => `اربح ${p}% من الأرباح بعملة Coins`,
    inviteSubPaused: "تحديثات وسجل برنامج الإحالة",
    wdHistoryTitle: "سجل السحوبات",
    wdHistorySub: "عرض المعاملات والإيصالات",
    communityTitle: "انضم لمجتمع تيليجرام",
    communitySub: "احصل على أحدث الأخبار والمكافآت",
    alertsTitle: "تنبيهات محادثة البوت",
    alertsSub: (bot) => `إدارة إشعارات @${bot}`,
    supportTitle: "المساعدة والدعم",
    supportSub: "راسل الإدارة بخصوصية تامة",
  },
  support: {
    title: "المساعدة والدعم",
    subtitle: "أرسل رسالة خاصة مباشرة إلى فريق الإدارة.",
    confidentialInbox: "صندوق سري خاص بالإدارة فقط",
    sentTitle: "تم إرسال الرسالة للإدارة",
    sentDesc: (bot) => `تم حفظ طلبك بأمان. سيظهر الرد هنا وفي إشعارات @${bot}.`,
    reference: "المرجع",
    sendAnother: "إرسال رسالة أخرى",
    backToProfile: "العودة للحساب",
    topic: "الموضوع",
    topics: { general: "عام", tasks: "المهام", offers: "العروض", withdrawal: "السحب", account: "الحساب", bug: "بلاغ خطأ" },
    subject: "العنوان",
    subjectPlaceholder: "ملخص قصير للمشكلة...",
    message: "الرسالة",
    messagePlaceholder: "اكتب رسالتك هنا مع التفاصيل...",
    sending: "جارٍ الإرسال...",
    sendBtn: "إرسال للإدارة",
    myTickets: "تذاكر الدعم الخاصة بي",
    loadingTickets: "جارٍ التحميل...",
    noTickets: "لم تُرسل تذاكر دعم بعد.",
    adminReply: "رد الإدارة",
    errSubjectMin: "أدخل عنواناً قصيراً (3 أحرف على الأقل).",
    errMessageMin: "أدخل رسالة واضحة (5 أحرف على الأقل).",
    errSendFailed: "فشل إرسال الرسالة. حاول مجدداً.",
    unableToSendTitle: "تعذر الإرسال",
    statusLabels: { open: "مفتوحة", in_progress: "قيد المعالجة", resolved: "تم الحل", closed: "مغلقة" },
  },
  suspension: {
    titlePrefix: "الحساب",
    titleSuspendedHighlight: "موقوف",
    titleReviewPrefix: "الحساب",
    titleReviewHighlight: "قيد المراجعة",
    subtitleTemporary: "تم تقييد حسابك في Payvora مؤقتاً بسبب مخالفة السياسات.",
    subtitlePermanent: "تم إيقاف حسابك في Payvora بشكل دائم بسبب مخالفة السياسات.",
    subtitleUnderReview: "حسابك يخضع حالياً لمراجعة أمنية من قِبل فريق الإشراف.",
    detailsHeading: "تفاصيل الإيقاف",
    reviewHeading: "تفاصيل المراجعة",
    statusLabel: "الحالة",
    statusSuspended: "موقوف",
    statusPermanent: "إيقاف دائم",
    statusUnderReview: "قيد المراجعة",
    reasonLabel: "السبب",
    typeLabel: "نوع الإيقاف",
    typeTemporary: "مؤقت",
    typePermanent: "دائم",
    typeUnderReview: "قيد المراجعة",
    durationLabel: "المدة",
    reviewDateLabel: "تاريخ المراجعة",
    untilPrefix: (d) => `حتى ${d}`,
    daysRemaining: (d) => `${d} يوم`,
    lessThanDay: "أقل من 24 ساعة",
    pendingReviewTiming: "بانتظار المراجعة",
    appealEligibilityLabel: "أهلية الاستئناف",
    appealEligibleValue: "يحق طلب مراجعة",
    appealClosedValue: "قرار نهائي · لا يوجد استئناف",
    reviewStatusLabel: "حالة الطلب",
    reviewStatusPending: "بانتظار الفحص الأمني",
    reviewStatusSubmitted: "تم التقديم · قيد المراجعة",
    reviewStatusInProgress: "قيد التحقيق",
    reviewStatusReplied: "تم رد الإدارة · راجع التحديثات",
    caseIdLabel: "رقم الحالة",
    needHelpTitle: "تحتاج مساعدة؟",
    needHelpTemporary: "إذا كنت تعتقد أن هذا الإجراء تم بالخطأ، تواصل مع الدعم لطلب مراجعة باستخدام رقم الحالة.",
    needHelpPermanentAppeal: "إذا كنت تعتقد أن هذا الإيقاف الدائم تم عن طريق الخطأ، يمكنك تقديم طلب مراجعة عبر الدعم.",
    needHelpPermanentClosed: "هذا القرار الدائم نهائي ولا يقبل طلبات استئناف إضافية.",
    needHelpUnderReview: "يقوم فريقنا بمراجعة حالتك حالياً. يمكنك متابعة حالة طلبك والردود أدناه.",
    contactSupportBtn: "تواصل مع الدعم",
    viewDetailsBtn: "عرض تفاصيل الإيقاف",
    securityFooter: "أمان حساب Payvora",
    supportSheetTitle: "التواصل مع الدعم",
    supportSheetSubtitle: (c) => `أرسل طلب مراجعة أو رسالة إلى الدعم بمرجع الحالة #${c}.`,
    appealDisabledTitle: "تم إغلاق الاستئناف لهذه الحالة",
    appealDisabledDesc: "تم تصنيف هذا الإيقاف الدائم كقرار نهائي ولا يمكن تقديم طلبات مراجعة جديدة.",
    appealSubjectDefault: (c) => `طلب مراجعة - الحالة #${c}`,
    subjectLabel: "الموضوع",
    messageLabel: "تفاصيل الطلب",
    messagePlaceholder: "اشرح بوضوح سبب طلبك لمراجعة هذا القرار...",
    sendAppealBtn: "إرسال الطلب",
    sendingAppeal: "جارٍ الإرسال...",
    appealSubmittedTitle: "تم إرسال الطلب",
    appealSubmittedDesc: (ref) => `تم استلام طلب المراجعة (${ref}) وإدراجه لدى الدعم.`,
    yourRequests: "طلبات المراجعة والدعم",
    noRequestsYet: "لم يتم إرسال طلبات دعم لهذه الحالة بعد.",
    adminReplyLabel: "رد الإدارة",
    refreshStatusBtn: "تحديث حالة الحساب",
    checkingStatus: "جارٍ التحقق...",
    statusStillRestricted: "لا يزال الحساب مقيداً خلال فترة المراجعة.",
    modalDetailsTitle: "التفاصيل الكاملة للإيقاف",
    restrictedOnLabel: "تاريخ التقييد",
    scheduledLiftLabel: "تاريخ الانتهاء / المراجعة",
    moderationNoteLabel: "ملاحظات الإدارة",
    defaultNote: "تم تقييد الحساب وفق مراجعة الأمان والالتزام بالسياسات.",
    restrictedFeaturesTitle: "الميزات المقيدة",
    restrictedFeaturesDesc: "تتوقف المهام والعروض والمكافأة اليومية والسحب حتى تتم تسوية هذه الحالة.",
    closeBtn: "إغلاق",
  },
};

// Concise, natural localized dictionaries for ru, es, pt, hi, id, tr, fr
function makeTranslation(overrides: {
  common: AppTranslations["common"];
  splash: AppTranslations["splash"];
  gates: AppTranslations["gates"];
  nav: AppTranslations["nav"];
  alerts: AppTranslations["alerts"];
  dashboard: AppTranslations["dashboard"];
  tasks: AppTranslations["tasks"];
  taskDetails: AppTranslations["taskDetails"];
  offerwall: AppTranslations["offerwall"];
  wallet: AppTranslations["wallet"];
  referrals: AppTranslations["referrals"];
  profile: AppTranslations["profile"];
  support: AppTranslations["support"];
  suspension: AppTranslations["suspension"];
}): AppTranslations {
  return overrides;
}

const ru = makeTranslation({
  common: { back: "Назад", cancel: "Отмена", ok: "ОК", retry: "Повторить", refresh: "Обновить", loading: "Загрузка...", copy: "Копировать", copied: "Скопировано!", earned: "Заработано", completed: "Выполнено", pending: "Ожидание", reasonPrefix: "Причина:" },
  splash: { tagline: "Зарабатывай · Играй · Выводи", connectingTelegram: "Подключение к Telegram", verifyingSession: "Проверка сессии", syncingWallet: "Синхронизация кошелька", ready: "Готово", slowNetwork: "Медленное соединение, всё ещё проверяем...", retryConnection: "Повторить", securedViaTelegram: "Защищено через Telegram" },
  gates: { vpnTitle: "Ограничение безопасности", vpnBody: "Доступ запрещён из-за VPN или прокси. Отключите VPN и откройте снова.", authFailedTitle: "Ошибка входа", openAppTitle: "Payvora в Telegram", openAppBody: "Откройте приложение через официального бота Telegram для безопасного входа.", retryVerification: "Повторить", verifying: "Проверка...", openInBot: (b) => `Открыть в @${b}`, authRequired: "Требуется вход", restartFromBot: (e, b) => `${e}. Перезапустите из @${b}.`, joinChannelTitle: "Подпишитесь на канал", joinChannelBody: "Чтобы открыть кошелёк Payvora и получать выплаты, сначала подпишитесь на наш официальный канал.", joinHandle: (h) => `Вступить в @${h}`, step1Desc: "Нажмите «Вступить», подпишитесь и вернитесь", verifyMembership: "Проверить подписку", step2Desc: "Мгновенная серверная проверка активирует аккаунт", verifyingMembership: "Проверка подписки...", verifyContinue: "Проверить и продолжить", verifiedFooter: "Проверено через Telegram Bot API", notConfirmedErr: (h) => `Подписка на @${h} ещё не подтверждена. Вступите в канал и нажмите «Проверить».` },
  nav: { home: "Главная", offers: "Офферы", tasks: "Задания", wallet: "Кошелёк", profile: "Профиль", telegramMember: "Участник Telegram", memberFallback: "Участник Payvora", openInboxUnread: (c) => `Уведомления (${c} новых)`, openInbox: "Уведомления" },
  alerts: { title: "Уведомления", unreadLabel: (c) => `${c} непрочитанных`, syncedWithBot: (b) => `Синхронизировано с @${b}`, inbox: "Входящие", preferences: "Настройки", markAllRead: "Прочитать все", loading: "Загрузка...", emptyTitle: "Пока нет уведомлений", emptyDesc: "Здесь появятся одобрения заданий, реферальные бонусы и статус выплат.", unreadTag: "Новое", justNow: "Только что", minsAgo: (m) => `${m}м назад`, hoursAgo: (h) => `${h}ч назад`, catReferral: "Реферал", catTask: "Задание", catOffer: "Оффер", catSystem: "Система", prefsInfo: (b) => `Уведомления приходят сюда и в чат с @${b}.`, prefTgTitle: "Уведомления в боте", prefTgDesc: (b) => `Получать все уведомления в чате @${b}`, prefRefTitle: "Рефералы", prefRefDesc: "Уведомления о новых друзьях и комиссиях", prefTaskTitle: "Задания", prefTaskDesc: "Новые задания и результаты проверки", prefOfferTitle: "Офферы и опросы", prefOfferDesc: "Начисления за выполненные офферы", openBotChat: (b) => `Открыть чат @${b}` },
  dashboard: { maintenanceDefault: "Проводятся технические работы. Вывод средств временно приостановлен.", availableBalance: "Доступный баланс", offers: "Офферы", tasks: "Задания", withdraw: "Вывод", friends: "Друзья", dailyCheckIn: "Ежедневный бонус", coinSingular: "Coin", coinPlural: "Coins", dailySubActive: (p) => `Забирайте +${p} Coins каждые 24 часа`, dailySubPaused: "Ежедневный бонус временно приостановлен", claim: "Забрать", claiming: "Получение...", claimed: "Получено", paused: "Пауза", authReqTitle: "Нужен вход", authReqMsg: (b) => `Откройте Payvora через @${b} для получения награды.`, dailySuccessTitle: "Бонус получен!", dailySuccessMsg: (p, u) => `На ваш баланс зачислено +${p} ${u}.`, dailyAlreadyMsg: "Сегодняшний бонус уже получен.", sessionExpiredTitle: "Сессия истекла", sessionExpiredMsg: (b) => `Перезапустите приложение из @${b}.`, dailyErrMsg: "Не удалось получить бонус. Попробуйте позже.", partnerOfferwalls: "Партнёрские офферволы", viewPartners: "Все партнёры", surveysBadge: "Опросы", paidSurveys: "Платные опросы", paidSurveysDesc: "Проходите опросы и зарабатывайте", openSurveyWalls: "Открыть опросы", gamesAppsBadge: "Игры и Apps", offerPartners: "Оффер-партнёры", offerPartnersDesc: "MyLead и игровые задания", openOfferwalls: "Открыть офферволы", approvedTasks: "Одобрено заданий", pendingReview: "На проверке", inviteTitle: "Зови друзей и зарабатывай", inviteBonus: (p) => `Получайте ${p}% от прибыли Payvora в Coins!`, inviteFallback: "Делитесь ссылкой и отслеживайте доход", inviteNow: "Пригласить" },
  tasks: { tabs: { All: "Все", Social: "Соцсети", Reviews: "Отзывы", Apps: "Приложения", "Sign Up": "Регистрация", Other: "Другое" }, searchPlaceholder: "Поиск по названию или категории...", searchAria: "Поиск заданий", clearSearch: "Очистить", heroTitleLine1: "Выполняйте задания", heroTitleLine2: "Зарабатывайте больше!", heroSubtitle: "Подписки, лайки и простые действия с мгновенной наградой.", viewTasks: "К заданиям", taskStats: "Статистика", myCompleted: "Выполненные", availableTasks: "Доступные", statCompleted: "Готово", statEarned: "Заработано", statInReview: "На проверке", tabAvailable: (n) => `Доступно (${n})`, tabPending: (n) => `Проверка (${n})`, tabCompleted: (n) => `Готово (${n})`, tabDeclined: (n) => `Отклонено (${n})`, declinedAlertTitle: (n) => `${n} отклонённых заданий можно пересдать`, declinedAlertSub: "Нажмите, чтобы исправить и загрузить новый скриншот", loading: "Загрузка заданий...", noMatch: "Нет заданий по вашему фильтру.", resetFilters: "Сбросить фильтры", allCaughtUp: "Всё выполнено!", allCaughtUpDesc: "Вы уже отправили все доступные задания.", viewPendingBtn: (n) => `На проверке (${n})`, resubmitDeclinedBtn: (n) => `Пересдать (${n})`, noActiveTasks: "Сейчас нет активных заданий. Загляните позже!", instant: "Мгновенно", declinedResubmit: "Отклонено · Пересдать", tapUploadProof: "Нажмите для загрузки нового скриншота", slotsLeft: (a, t) => `Осталось ${a}/${t}`, inReviewCount: (n) => `${n} на проверке`, awaitingReview: (n) => `Заданий на проверке: ${n}`, pendingAmount: (c) => `+${c} ожидается`, noPendingTitle: "Нет заданий на проверке", noPendingDesc: "Отправленные задания появятся здесь.", submittedOn: (d) => `Отправлено ${d}`, pendingReviewBadge: "На проверке", completedCountLabel: (n) => `Выполнено: ${n}`, totalEarnedLabel: (c) => `Всего: +${c}`, noCompletedTitle: "Нет выполненных заданий", noCompletedDesc: "Выполняйте задания и получайте награды на кошелёк.", approvedBadge: "Одобрено", completedOn: (d) => `Завершено ${d}`, declinedBadge: "Отклонено", reviewedOn: (d) => `Проверено ${d}`, tapFixResubmit: "Нажмите, чтобы исправить", maxAttemptsReached: (m) => `Достигнут лимит попыток (${m})`, noLongerAccepting: "Задание больше не принимает отчёты" },
  taskDetails: { backToTasks: "Назад к заданиям", loadingDetails: "Загрузка задания...", unavailableTitle: "Задание недоступно", unavailableDesc: "Задание не найдено или завершено.", instantVerify: "Авто-проверка", slotsLeft: (r, m) => `Мест: ${r}/${m}`, inReview: (n) => `${n} на проверке`, minSuffix: (m) => `~${m} мин`, instructions: "Инструкция", autoStep1: "Нажмите «Открыть канал / группу» и подпишитесь с этого аккаунта.", autoStep2: "Вернитесь и нажмите «Проверить и забрать».", autoStep3: "Награда зачислится мгновенно — скриншот не нужен.", manualStep1: "Откройте ссылку и внимательно выполните условия.", manualStep2: "Сделайте чёткий скриншот выполнения.", manualStep3: "Загрузите скриншот ниже для проверки.", openChannelGroup: "Открыть канал / группу", openTaskLink: "Открыть ссылку", verifiedCredited: "Проверено и зачислено!", proofSubmitted: "Отчёт отправлен!", autoCreditedDesc: (c) => `+${c} зачислено на ваш баланс.`, manualSubmittedDesc: "Ваш отчёт отправлен на проверку.", completedEarned: (c) => `Выполнено · +${c}`, pendingReviewTitle: (c) => `На проверке · +${c}`, submissionDeclined: "Отчёт отклонён", submittedOnNote: (d, n) => `Отправлено ${d}.${n ? ` Комментарий: ${n}` : ""}`, maxAttemptsDesc: (m) => `Лимит попыток (${m}) исчерпан.`, noSlotsResubmitDesc: "Свободных мест больше нет.", browseAvailable: "Доступные задания", slotsReservedMsg: (p) => `Оставшиеся места (${p}) заняты на проверке.`, slotsFilledMsg: "Все места заняты.", prevDeclined: "Предыдущий отчёт отклонён", attemptOf: (c, m) => `Попытка ${c} из ${m}`, fixIssueHint: "Исправьте замечание и загрузите новый скриншот.", verifyingMembership: "Проверка подписки...", verifyAndClaim: (c) => `Проверить и забрать +${c}`, yourTgUsername: "Ваш Telegram @username", screenshotProof: "Скриншот-доказательство", tapSelectShot: "Выбрать скриншот", fileFormatHint: "PNG, JPG, WebP до 5MB", submitting: "Отправка...", resubmitBtn: "Отправить повторно", submitBtn: "Отправить на проверку", errValidImage: "Загрузите изображение PNG, JPG или WebP.", errImageSize: "Файл должен быть меньше 5MB.", errReopenTg: "Откройте Payvora внутри Telegram.", errInactive: "Задание больше не активно.", errCannotResubmit: "Повторная отправка невозможна.", errEnterUsername: "Введите ваш Telegram username.", errAttachProof: "Прикрепите скриншот.", errSubmitFailed: "Ошибка отправки. Попробуйте снова.", errVerifyFailed: "Проверка не пройдена. Убедитесь, что подписались на канал.", optimizingProof: "Сжатие скриншота...", uploadingProof: "Загрузка фото...", verifyingProof: "Проверка и отправка..." },
  offerwall: { earnMore: "Больше дохода", chooseOfferwall: "Выберите оффервол", chooseDesc: "Выберите партнёра ниже и получайте награды.", earnedLabel: (c) => `Заработано: ${c}`, completedLabel: (n) => `Выполнено: ${n}`, vpnDetectedTitle: "Обнаружен VPN/Proxy", vpnDetectedDesc: "Отключите VPN и нажмите «Повторить».", partnersTitle: "Партнёры", activityTitle: "Моя активность", partnersSub: "Выполняйте офферы от проверенных партнёров.", activitySub: "Статус начислений и история офферов.", activityBtn: "История", partnersBtn: "Партнёры", showingCategory: (c) => `Категория: ${c}`, showAll: "Показать все", reportTitle: "Сообщить о пропавшей награде", reportDesc: "Укажите дату и выполненный шаг (мин. 10 символов).", reportPlaceholder: "Опишите выполненное действие...", submitting: "Отправка...", submitReview: "Отправить", reloadTitle: "Обновить", openBrowserTitle: "В браузере", connectingTo: (n) => `Подключение к ${n}...`, authReqMsg: (b) => `Откройте Payvora через @${b}.`, historyUnavailTitle: "История недоступна", historyUnavailMsg: "Не удалось загрузить активность.", ticketSubmittedTitle: "Запрос отправлен", ticketSubmittedMsg: (b) => `Ответ придёт в уведомлениях @${b}.`, couldNotSubmitTitle: "Ошибка", tryAgainMsg: "Попробуйте снова.", trustedPartner: "Надёжный партнёр", comingSoon: "Скоро", openBtn: "Открыть", soonBtn: "Скоро", noMatchTitle: "Нет совпадений", noPartnersTitle: "Нет партнёров", noMatchDesc: "По фильтру ничего не найдено.", noPartnersDesc: "Офферволы временно скрыты.", showAllPartners: "Показать всех", noActivityTitle: "Активности пока нет", noActivityDesc: "Откройте любого партнёра для заработка.", partnerCompletions: "Выполненные офферы", offerProgress: "Прогресс офферов", rewardTickets: "Запросы по наградам", missingRewardBtn: "Нет награды?", replyPrefix: "Ответ:", partnerFallbackDesc: "Выполняйте задания и получайте награды.", partnerFallbackHighlight: "Проверено", partnerFallbackRegion: "Весь мир", partnerCopy: { mylead: { description: "Устанавливайте приложения и проходите опросы.", highlight: "Высокие ставки", region: "Весь мир" }, ayet: { description: "Играйте в игры и выполняйте задания.", highlight: "Лучшие офферы", region: "Весь мир" }, lootably: { description: "Приложения, игры и мгновенные выплаты.", highlight: "Топ-награды", region: "Весь мир" }, torox: { description: "Выполняйте задания и увеличивайте доход.", highlight: "Премиум-офферы", region: "Весь мир" }, adgate: { description: "Простые задания и стабильные награды.", highlight: "Надёжно", region: "Весь мир" }, cpx: { description: "Платные опросы с быстрым зачислением.", highlight: "Мгновенно", region: "Весь мир" }, tapjoy: { description: "Играйте и получайте Coins.", highlight: "Игры", region: "Весь мир" } }, statusLabels: { completed: "Завершён", credited: "Зачислено", resolved: "Решён", pending: "Ожидание", investigating: "Проверка", open: "Открыт", reversed: "Отменён", failed: "Ошибка", rejected: "Отклонён", started: "Начат" } },
  wallet: { payvoraBalance: "Баланс Payvora", suspended: "Аккаунт заблокирован", verifiedPayout: "Верифицированный кошелёк", withdrawFunds: "Вывести средства", historyTab: (n) => `История (${n})`, pausedTitle: "Вывод временно приостановлен", maintDefault: "Ведутся плановые технические работы.", pausedDefault: "Приём заявок на вывод временно остановлен.", selectMethod: "Способ вывода", minBadge: (u) => `Мин. $${u}`, noMethods: "Нет доступных методов вывода.", stablecoin: "Стейблкоин", methodDesc: { usdt: "Прямой вывод USDT TRC20", usdt_bep20: "Прямой вывод USDT в сети BSC (BEP20)", trx: "Прямой вывод на ваш TRON (TRX) кошелёк" }, amountLabel: "Сумма вывода ($)", maxBtn: "МАКС", addressLabels: { usdt: "Адрес USDT (TRC20)", usdt_bep20: "Адрес USDT (BEP20 / BSC)", trx: "Адрес TRON (TRX)" }, processing: "Обработка...", pausedBtn: "Вывод приостановлен", requestPayout: "Запросить вывод", txHistory: "История операций", loadingHistory: "Загрузка истории...", noTxYet: "Операций пока нет. Начните с офферов или заданий!", advRefComm: "Реферальная комиссия рекламодателя", advRefRev: "Возврат комиссии рекламодателя", showMore: (n) => `Показать ещё (${n})`, securityNotice: (u, c) => `Выплаты проверяются до 24 часов. Минимум: $${u} (${c}).`, errAddressEmpty: "Введите адрес кошелька.", errTrc20: "Введите корректный адрес TRC20 / TRX (начинается с 'T', 34 символа).", errBep20: "Введите корректный адрес BEP20 (начинается с '0x', 42 символа).", authReqMsg: (b) => `Откройте Payvora через @${b}.`, selectMethodTitle: "Выберите метод", selectMethodMsg: "Выберите способ вывода.", minAmountTitle: "Минимальная сумма", minAmountMsg: (u) => `Минимум для вывода: $${u}.`, insuffTitle: "Недостаточно средств", insuffMsg: (u) => `Ваш баланс: $${u}.`, invalidAddrTitle: "Неверный адрес", wdSubmittedTitle: "Заявка создана!", wdSubmittedMsg: (u, m) => `Вывод $${u} (${m}) отправлен на проверку.`, wdFailedTitle: "Ошибка вывода", wdFailedMsg: "Проверьте баланс и адрес.", statusLabels: { pending: "Ожидает", processing: "В обработке", completed: "Выполнено", approved: "Одобрено", paid: "Выплачено", rejected: "Отклонено", reversed: "Отменено", failed: "Ошибка" } },
  referrals: { inviteTitle: "Приглашайте друзей", inviteDesc: (w) => `Получайте ${w}% от прибыли Payvora мгновенно в Coins, когда приглашённые друзья выполняют задания или офферы.`, invitePausedDesc: "Реферальные начисления временно приостановлены.", inviteFriendsBtn: "Пригласить", copyLinkBtn: "Ссылка", friendsInvited: "Друзей", offerwallCommission: "Доход с рефералов", myReferralsTitle: (n) => `Мои рефералы (${n})`, loadingReferrals: "Загрузка...", noReferralsYet: "Пока нет рефералов. Поделитесь ссылкой!", joinedDate: (d) => `С ${d}`, showMore: (n) => `Показать ещё (${n})`, shareMessage: "Присоединяйся к Payvora и зарабатывай на простых заданиях!", earnedFromFriend: "Получено", accruingRemainder: (c) => `Накопление: ${c} Coins (зачислится от 0.1 Coins)`, pendingAdvBonus: (c) => `В ожидании от рекламы: +${c}` },
  profile: { memberFallback: "Участник Payvora", tgIdPrefix: "Telegram ID:", notConnected: "Не подключён", active: "Активен", suspended: "Заблокирован", channelVerified: "Канал подтверждён", verificationPending: "Нужна проверка", accountId: "ID аккаунта", walletBalance: "Баланс", languageTitle: "Язык приложения и бота", languageSubtitle: "Синхронизировано с Telegram-ботом", languageSyncedHint: (b) => `Действует в Mini App и @${b}`, languageSavedMsg: (l) => `Язык изменён на ${l}`, inviteTitle: "Пригласить друзей", inviteSubActive: (p) => `Доля ${p}% от прибыли в Coins`, inviteSubPaused: "История приглашений", wdHistoryTitle: "История выводов", wdHistorySub: "Транзакции и чеки", communityTitle: "Наш Telegram-канал", communitySub: "Новости и бонусы", alertsTitle: "Уведомления бота", alertsSub: (b) => `Настройка уведомлений @${b}`, supportTitle: "Поддержка", supportSub: "Написать администраторам" },
  support: { title: "Поддержка", subtitle: "Напишите личное сообщение администраторам Payvora.", confidentialInbox: "Конфиденциальный чат с администрацией", sentTitle: "Сообщение отправлено", sentDesc: (b) => `Ответ появится здесь и в уведомлениях @${b}.`, reference: "Номер", sendAnother: "Отправить ещё", backToProfile: "В профиль", topic: "Тема", topics: { general: "Общее", tasks: "Задания", offers: "Офферы", withdrawal: "Вывод", account: "Аккаунт", bug: "Ошибка" }, subject: "Заголовок", subjectPlaceholder: "Кратко опишите вопрос...", message: "Сообщение", messagePlaceholder: "Опишите подробнее...", sending: "Отправка...", sendBtn: "Отправить", myTickets: "Мои обращения", loadingTickets: "Загрузка...", noTickets: "Обращений пока нет.", adminReply: "Ответ поддержки", errSubjectMin: "Минимум 3 символа в заголовке.", errMessageMin: "Минимум 5 символов в сообщении.", errSendFailed: "Не удалось отправить.", unableToSendTitle: "Ошибка", statusLabels: { open: "Открыт", in_progress: "В работе", resolved: "Решён", closed: "Закрыт" } },
  suspension: {
    titlePrefix: "Аккаунт",
    titleSuspendedHighlight: "Заблокирован",
    titleReviewPrefix: "Аккаунт",
    titleReviewHighlight: "На проверке",
    subtitleTemporary: "Ваш аккаунт Payvora временно ограничен из-за нарушения правил.",
    subtitlePermanent: "Ваш аккаунт Payvora заблокирован навсегда за нарушение правил.",
    subtitleUnderReview: "Ваш аккаунт проходит проверку службой безопасности Payvora.",
    detailsHeading: "Детали блокировки",
    reviewHeading: "Детали проверки",
    statusLabel: "Статус",
    statusSuspended: "Заблокирован",
    statusPermanent: "Вечная блокировка",
    statusUnderReview: "На проверке",
    reasonLabel: "Причина",
    typeLabel: "Тип блокировки",
    typeTemporary: "Временная",
    typePermanent: "Постоянная",
    typeUnderReview: "На проверке",
    durationLabel: "Срок",
    reviewDateLabel: "Дата пересмотра",
    untilPrefix: (d) => `До ${d}`,
    daysRemaining: (d) => `${d} дн.`,
    lessThanDay: "Менее 24 часов",
    pendingReviewTiming: "Ожидает проверки",
    appealEligibilityLabel: "Апелляция",
    appealEligibleValue: "Можно оспорить",
    appealClosedValue: "Окончательное решение · Без апелляции",
    reviewStatusLabel: "Статус заявки",
    reviewStatusPending: "Ожидает проверки",
    reviewStatusSubmitted: "Подана · На рассмотрении",
    reviewStatusInProgress: "Идёт расследование",
    reviewStatusReplied: "Есть ответ поддержки",
    caseIdLabel: "ID дела",
    needHelpTitle: "Нужна помощь?",
    needHelpTemporary: "Если вы считаете это ошибкой, свяжитесь с поддержкой и укажите Case ID.",
    needHelpPermanentAppeal: "Если блокировка ошибочна, отправьте апелляцию в поддержку с вашим Case ID.",
    needHelpPermanentClosed: "Это окончательное решение; подача апелляции недоступна.",
    needHelpUnderReview: "Команда проверяет ваш аккаунт. Статус заявки отображается ниже.",
    contactSupportBtn: "Связаться с поддержкой",
    viewDetailsBtn: "Подробнее о блокировке",
    securityFooter: "Безопасность аккаунта Payvora",
    supportSheetTitle: "Поддержка и апелляции",
    supportSheetSubtitle: (c) => `Отправьте запрос на пересмотр по делу #${c}.`,
    appealDisabledTitle: "Апелляции закрыты",
    appealDisabledDesc: "Для этого решения подача апелляции недоступна.",
    appealSubjectDefault: (c) => `Запрос пересмотра - #${c}`,
    subjectLabel: "Тема",
    messageLabel: "Сообщение",
    messagePlaceholder: "Опишите причину для пересмотра блокировки...",
    sendAppealBtn: "Отправить запрос",
    sendingAppeal: "Отправка...",
    appealSubmittedTitle: "Запрос отправлен",
    appealSubmittedDesc: (ref) => `Обращение (${ref}) передано модераторам.`,
    yourRequests: "Ваши обращения",
    noRequestsYet: "Обращений по этому делу пока нет.",
    adminReplyLabel: "Ответ администратора",
    refreshStatusBtn: "Проверить статус",
    checkingStatus: "Проверка...",
    statusStillRestricted: "Ограничение всё ещё активно.",
    modalDetailsTitle: "Подробности блокировки",
    restrictedOnLabel: "Дата блокировки",
    scheduledLiftLabel: "Окончание / Пересмотр",
    moderationNoteLabel: "Примечание модератора",
    defaultNote: "Доступ ограничен после проверки соблюдения правил.",
    restrictedFeaturesTitle: "Ограниченные функции",
    restrictedFeaturesDesc: "Задания, офферы, бонусы и вывод временно недоступны.",
    closeBtn: "Закрыть",
  },
});

const es = makeTranslation({
  common: { back: "Volver", cancel: "Cancelar", ok: "OK", retry: "Reintentar", refresh: "Actualizar", loading: "Cargando...", copy: "Copiar", copied: "¡Copiado!", earned: "Ganado", completed: "Completado", pending: "Pendiente", reasonPrefix: "Motivo:" },
  splash: { tagline: "Gana · Juega · Retira", connectingTelegram: "Conectando con Telegram", verifyingSession: "Verificando sesión", syncingWallet: "Sincronizando billetera", ready: "Listo", slowNetwork: "Conexión lenta, verificando...", retryConnection: "Reintentar", securedViaTelegram: "Protegido por Telegram" },
  gates: { vpnTitle: "Restricción de Seguridad", vpnBody: "Acceso denegado por detección de VPN o Proxy. Desactívalo y vuelve a abrir.", authFailedTitle: "Error de Autenticación", openAppTitle: "App Payvora Telegram", openAppBody: "Abre la app desde el bot oficial en Telegram para conectar tu cuenta.", retryVerification: "Reintentar", verifying: "Verificando...", openInBot: (b) => `Abrir en @${b}`, authRequired: "Autenticación Requerida", restartFromBot: (e, b) => `${e}. Reinicia desde @${b}.`, joinChannelTitle: "Únete al Canal Oficial", joinChannelBody: "Para desbloquear tu billetera Payvora y recibir pagos, únete primero a nuestro canal oficial.", joinHandle: (h) => `Unirse a @${h}`, step1Desc: "Toca Unirse abajo, suscríbete y vuelve aquí", verifyMembership: "Verificar Membresía", step2Desc: "Verificación instantánea en el servidor", verifyingMembership: "Verificando membresía...", verifyContinue: "Verificar y Continuar", verifiedFooter: "Verificado vía Telegram Bot API", notConfirmedErr: (h) => `Membresía en @${h} aún no confirmada. Únete y pulsa Verificar.` },
  nav: { home: "Inicio", offers: "Ofertas", tasks: "Tareas", wallet: "Billetera", profile: "Perfil", telegramMember: "Miembro Telegram", memberFallback: "Miembro Payvora", openInboxUnread: (c) => `Notificaciones (${c} sin leer)`, openInbox: "Notificaciones" },
  alerts: { title: "Notificaciones", unreadLabel: (c) => `${c} sin leer`, syncedWithBot: (b) => `Sincronizado con @${b}`, inbox: "Bandeja", preferences: "Ajustes", markAllRead: "Marcar todo leído", loading: "Cargando...", emptyTitle: "Sin notificaciones", emptyDesc: "Aquí aparecerán aprobaciones, bonos y retiros.", unreadTag: "No leído", justNow: "Ahora", minsAgo: (m) => `Hace ${m}m`, hoursAgo: (h) => `Hace ${h}h`, catReferral: "Referido", catTask: "Tarea", catOffer: "Oferta", catSystem: "Sistema", prefsInfo: (b) => `Las alertas llegan aquí y a tu chat de @${b}.`, prefTgTitle: "Alertas en Bot", prefTgDesc: (b) => `Recibe alertas directo en @${b}`, prefRefTitle: "Referidos", prefRefDesc: "Cuando un amigo se une o genera comisión", prefTaskTitle: "Tareas", prefTaskDesc: "Nuevas tareas y aprobaciones", prefOfferTitle: "Ofertas y Encuestas", prefOfferDesc: "Cuando se acreditan tus recompensas", openBotChat: (b) => `Abrir Chat @${b}` },
  dashboard: { maintenanceDefault: "Payvora está en mantenimiento programado. Retiros pausados temporalmente.", availableBalance: "Saldo Disponible", offers: "Ofertas", tasks: "Tareas", withdraw: "Retirar", friends: "Amigos", dailyCheckIn: "Check-In Diario", coinSingular: "Coin", coinPlural: "Coins", dailySubActive: (p) => `Reclama +${p} Coins cada 24h`, dailySubPaused: "Check-in pausado temporalmente", claim: "Reclamar", claiming: "Reclamando...", claimed: "Reclamado", paused: "Pausado", authReqTitle: "Inicio requerido", authReqMsg: (b) => `Abre Payvora desde @${b}.`, dailySuccessTitle: "¡Recompensa Reclamada!", dailySuccessMsg: (p, u) => `Recibiste +${p} ${u} en tu billetera.`, dailyAlreadyMsg: "Ya reclamaste la recompensa de hoy.", sessionExpiredTitle: "Sesión Expirada", sessionExpiredMsg: (b) => `Reinicia desde @${b}.`, dailyErrMsg: "Inténtalo más tarde.", partnerOfferwalls: "Muros de Ofertas", viewPartners: "Ver Socios", surveysBadge: "Encuestas", paidSurveys: "Encuestas Pagadas", paidSurveysDesc: "Responde encuestas y gana", openSurveyWalls: "Abrir Encuestas", gamesAppsBadge: "Juegos y Apps", offerPartners: "Socios de Ofertas", offerPartnersDesc: "Juegos y apps de MyLead", openOfferwalls: "Abrir Ofertas", approvedTasks: "Tareas Aprobadas", pendingReview: "En Revisión", inviteTitle: "Invita y Gana", inviteBonus: (p) => `¡Gana ${p}% de las ganancias de Payvora en Coins!`, inviteFallback: "Comparte tu enlace y gana", inviteNow: "Invitar" },
  tasks: { tabs: { All: "Todas", Social: "Social", Reviews: "Reseñas", Apps: "Apps", "Sign Up": "Registro", Other: "Otros" }, searchPlaceholder: "Buscar tareas...", searchAria: "Buscar tareas", clearSearch: "Limpiar", heroTitleLine1: "Completa Tareas", heroTitleLine2: "¡Gana Más!", heroSubtitle: "Sigue canales y completa tareas simples.", viewTasks: "Ver Tareas", taskStats: "Estadísticas", myCompleted: "Completadas", availableTasks: "Disponibles", statCompleted: "Hechas", statEarned: "Ganado", statInReview: "En Revisión", tabAvailable: (n) => `Disponibles (${n})`, tabPending: (n) => `Pendientes (${n})`, tabCompleted: (n) => `Completadas (${n})`, tabDeclined: (n) => `Rechazadas (${n})`, declinedAlertTitle: (n) => `${n} tarea(s) por reenviar`, declinedAlertSub: "Toca para corregir y subir prueba nueva", loading: "Cargando tareas...", noMatch: "Sin coincidencias.", resetFilters: "Restablecer", allCaughtUp: "¡Todo al día!", allCaughtUpDesc: "Ya enviaste todas las tareas disponibles.", viewPendingBtn: (n) => `Ver ${n} Pendientes`, resubmitDeclinedBtn: (n) => `Reenviar ${n}`, noActiveTasks: "No hay tareas activas ahora.", instant: "Instantánea", declinedResubmit: "Rechazada · Reenviar", tapUploadProof: "Toca para subir nueva prueba", slotsLeft: (a, t) => `${a}/${t} cupos`, inReviewCount: (n) => `${n} en revisión`, awaitingReview: (n) => `${n} en revisión`, pendingAmount: (c) => `+${c} pendiente`, noPendingTitle: "Sin tareas pendientes", noPendingDesc: "Tus envíos aparecerán aquí.", submittedOn: (d) => `Enviada ${d}`, pendingReviewBadge: "En Revisión", completedCountLabel: (n) => `${n} completada(s)`, totalEarnedLabel: (c) => `Total: +${c}`, noCompletedTitle: "Sin tareas completadas", noCompletedDesc: "Completa tareas para ganar recompensas.", approvedBadge: "Aprobada", completedOn: (d) => `Completada ${d}`, declinedBadge: "Rechazada", reviewedOn: (d) => `Revisada ${d}`, tapFixResubmit: "Toca para corregir", maxAttemptsReached: (m) => `Límite máximo (${m}) alcanzado`, noLongerAccepting: "Ya no acepta envíos" },
  taskDetails: { backToTasks: "Volver a Tareas", loadingDetails: "Cargando...", unavailableTitle: "Tarea No Disponible", unavailableDesc: "Esta tarea ya no está activa.", instantVerify: "Verificación Instantánea", slotsLeft: (r, m) => `${r}/${m} Cupos`, inReview: (n) => `${n} en revisión`, minSuffix: (m) => `~${m} min`, instructions: "Instrucciones", autoStep1: "Toca Abrir Canal abajo y únete con tu cuenta.", autoStep2: "Vuelve y pulsa Verificar y Reclamar.", autoStep3: "Tu recompensa se acredita al instante.", manualStep1: "Abre el enlace y cumple los requisitos.", manualStep2: "Toma una captura de pantalla clara.", manualStep3: "Sube la captura abajo para verificar.", openChannelGroup: "Abrir Canal / Grupo", openTaskLink: "Abrir Enlace", verifiedCredited: "¡Verificado y Acreditado!", proofSubmitted: "¡Prueba Enviada!", autoCreditedDesc: (c) => `+${c} acreditado a tu saldo.`, manualSubmittedDesc: "Tu prueba pasó a En Revisión.", completedEarned: (c) => `Completado · +${c}`, pendingReviewTitle: (c) => `En Revisión · +${c}`, submissionDeclined: "Envío Rechazado", submittedOnNote: (d, n) => `Enviado el ${d}.${n ? ` Nota: ${n}` : ""}`, maxAttemptsDesc: (m) => `Alcanzaste el máximo de ${m} intentos.`, noSlotsResubmitDesc: "No quedan cupos abiertos.", browseAvailable: "Ver Disponibles", slotsReservedMsg: (p) => `Los ${p} cupos restantes están en revisión.`, slotsFilledMsg: "Cupos agotados.", prevDeclined: "Envío Anterior Rechazado", attemptOf: (c, m) => `Intento ${c} de ${m}`, fixIssueHint: "Corrige el motivo y sube nueva captura.", verifyingMembership: "Verificando...", verifyAndClaim: (c) => `Verificar y Reclamar +${c}`, yourTgUsername: "Tu @usuario de Telegram", screenshotProof: "Captura de Prueba", tapSelectShot: "Toca para elegir captura", fileFormatHint: "PNG, JPG, WebP máx 5MB", submitting: "Enviando...", resubmitBtn: "Reenviar Prueba", submitBtn: "Enviar Prueba", errValidImage: "Sube una imagen PNG, JPG o WebP.", errImageSize: "Máximo 5MB.", errReopenTg: "Reabre Payvora en Telegram.", errInactive: "Tarea inactiva.", errCannotResubmit: "No se puede reenviar.", errEnterUsername: "Ingresa tu usuario de Telegram.", errAttachProof: "Adjunta una captura.", errSubmitFailed: "Error al enviar.", errVerifyFailed: "Verifica que te hayas unido al canal.", optimizingProof: "Optimizando imagen...", uploadingProof: "Subiendo captura...", verifyingProof: "Verificando y enviando..." },
  offerwall: { earnMore: "Gana Más", chooseOfferwall: "Elige un Offerwall", chooseDesc: "Elige un socio para empezar a ganar.", earnedLabel: (c) => `Ganado: ${c}`, completedLabel: (n) => `${n} completadas`, vpnDetectedTitle: "VPN o Proxy Detectado", vpnDetectedDesc: "Desactiva tu VPN y pulsa Reintentar.", partnersTitle: "Socios", activityTitle: "Mi Actividad", partnersSub: "Completa ofertas de socios confiables.", activitySub: "Historial de ofertas y créditos.", activityBtn: "Actividad", partnersBtn: "Socios", showingCategory: (c) => `Categoría: ${c}`, showAll: "Ver Todos", reportTitle: "Reportar Recompensa Faltante", reportDesc: "Indica fecha y nivel completado (mín. 10 caracteres).", reportPlaceholder: "Describe el paso completado...", submitting: "Enviando...", submitReview: "Enviar", reloadTitle: "Recargar", openBrowserTitle: "Abrir fuera", connectingTo: (n) => `Conectando con ${n}...`, authReqMsg: (b) => `Abre desde @${b}.`, historyUnavailTitle: "Historial No Disponible", historyUnavailMsg: "No se pudo cargar tu historial.", ticketSubmittedTitle: "Ticket Enviado", ticketSubmittedMsg: (b) => `Recibirás actualización por @${b}.`, couldNotSubmitTitle: "No se pudo enviar", tryAgainMsg: "Intenta de nuevo.", trustedPartner: "Socio Confiable", comingSoon: "Pronto", openBtn: "Abrir", soonBtn: "Pronto", noMatchTitle: "Sin coincidencias", noPartnersTitle: "Sin socios disponibles", noMatchDesc: "Ningún socio coincide.", noPartnersDesc: "Ocultos temporalmente.", showAllPartners: "Ver Todos", noActivityTitle: "Sin actividad aún", noActivityDesc: "Abre un socio para empezar.", partnerCompletions: "Ofertas Completadas", offerProgress: "Progreso", rewardTickets: "Tickets de Soporte", missingRewardBtn: "¿Falta recompensa?", replyPrefix: "Respuesta:", partnerFallbackDesc: "Completa ofertas y gana.", partnerFallbackHighlight: "Verificado", partnerFallbackRegion: "Global", partnerCopy: { mylead: { description: "Instala apps, responde encuestas y más.", highlight: "Altas Recompensas", region: "Global" }, ayet: { description: "Juega y completa tareas.", highlight: "Mejores Ofertas", region: "Mundial" }, lootably: { description: "Apps, juegos y recompensas.", highlight: "Top", region: "Global" }, torox: { description: "Completa ofertas y aumenta tus ingresos.", highlight: "Premium", region: "Global" }, adgate: { description: "Completa ofertas fácilmente.", highlight: "Confiable", region: "Global" }, cpx: { description: "Encuestas con acreditación rápida.", highlight: "Crédito Rápido", region: "Global" }, tapjoy: { description: "Juega títulos destacados.", highlight: "Juegos", region: "Global" } }, statusLabels: { completed: "Completado", credited: "Completado", resolved: "Resuelto", pending: "Pendiente", investigating: "Revisando", open: "Abierto", reversed: "Revertido", failed: "Fallido", rejected: "Rechazado", started: "Iniciado" } },
  wallet: { payvoraBalance: "Saldo Payvora", suspended: "Cuenta Suspendida", verifiedPayout: "Cuenta Verificada", withdrawFunds: "Retirar Fondos", historyTab: (n) => `Historial (${n})`, pausedTitle: "Retiros Pausados", maintDefault: "Mantenimiento programado.", pausedDefault: "Retiros pausados temporalmente.", selectMethod: "Método de Retiro", minBadge: (u) => `Mín $${u}`, noMethods: "Sin métodos activos.", stablecoin: "Stablecoin", methodDesc: { usdt: "Pago directo en USDT TRC20", usdt_bep20: "Pago directo en BNB Smart Chain (BEP20)", trx: "Pago directo a tu billetera TRON" }, amountLabel: "Monto a retirar ($)", maxBtn: "MÁX", addressLabels: { usdt: "Dirección USDT (TRC20)", usdt_bep20: "Dirección USDT (BEP20 / BSC)", trx: "Dirección TRON (TRX)" }, processing: "Procesando...", pausedBtn: "Pausado", requestPayout: "Solicitar Retiro", txHistory: "Historial de Transacciones", loadingHistory: "Cargando...", noTxYet: "Aún no hay transacciones.", advRefComm: "Comisión de Referido Anunciante", advRefRev: "Reversión Referido Anunciante", showMore: (n) => `Ver Más (${n})`, securityNotice: (u, c) => `Pagos revisados en 24h. Mínimo $${u} (${c}).`, errAddressEmpty: "Ingresa tu dirección.", errTrc20: "Dirección TRON TRC20/TRX inválida (empieza por 'T', 34 caracteres).", errBep20: "Dirección BEP20 inválida (empieza por '0x', 42 caracteres).", authReqMsg: (b) => `Abre Payvora desde @${b}.`, selectMethodTitle: "Método", selectMethodMsg: "Elige un método válido.", minAmountTitle: "Monto Mínimo", minAmountMsg: (u) => `El mínimo es $${u}.`, insuffTitle: "Saldo Insuficiente", insuffMsg: (u) => `Tu saldo es $${u}.`, invalidAddrTitle: "Dirección Inválida", wdSubmittedTitle: "¡Retiro Enviado!", wdSubmittedMsg: (u, m) => `Retiro de $${u} vía ${m} enviado a revisión.`, wdFailedTitle: "Error", wdFailedMsg: "Verifica tu saldo y dirección.", statusLabels: { pending: "Pendiente", processing: "Procesando", completed: "Completado", approved: "Aprobado", paid: "Pagado", rejected: "Rechazado", reversed: "Revertido", failed: "Fallido" } },
  referrals: { inviteTitle: "Invita Amigos y Gana", inviteDesc: (w) => `Gana ${w}% de las ganancias de Payvora al instante en Coins cuando tus amigos completen tareas u ofertas.`, invitePausedDesc: "Bonos pausados temporalmente.", inviteFriendsBtn: "Invitar Amigos", copyLinkBtn: "Copiar Enlace", friendsInvited: "Invitados", offerwallCommission: "Ganancias por Referidos", myReferralsTitle: (n) => `Mis Referidos (${n})`, loadingReferrals: "Cargando...", noReferralsYet: "¡Comparte tu enlace para empezar!", joinedDate: (d) => `Unido ${d}`, showMore: (n) => `Ver Más (${n})`, shareMessage: "¡Únete a Payvora y gana dinero con ofertas y encuestas!", earnedFromFriend: "Ganado", accruingRemainder: (c) => `Acumulado: ${c} Coins (se acredita al llegar a 0.1 Coins)`, pendingAdvBonus: (c) => `Comisión de anunciante pendiente: +${c}` },
  profile: { memberFallback: "Miembro Payvora", tgIdPrefix: "Telegram ID:", notConnected: "Sin Conexión", active: "Activo", suspended: "Suspendido", channelVerified: "Canal Verificado", verificationPending: "Pendiente", accountId: "ID de Cuenta", walletBalance: "Saldo", languageTitle: "Idioma de App y Bot", languageSubtitle: "Sincronizado con el Bot", languageSyncedHint: (b) => `Aplica en App y @${b}`, languageSavedMsg: (l) => `Idioma cambiado a ${l}`, inviteTitle: "Invita y Gana", inviteSubActive: (p) => `Gana ${p}% de ganancias en Coins`, inviteSubPaused: "Historial de referidos", wdHistoryTitle: "Historial de Retiros", wdHistorySub: "Ver transacciones y recibos", communityTitle: "Comunidad Telegram", communitySub: "Novedades y bonos", alertsTitle: "Alertas en el Bot", alertsSub: (b) => `Gestionar alertas de @${b}`, supportTitle: "Ayuda y Soporte", supportSub: "Escribe a los administradores" },
  support: { title: "Ayuda y Soporte", subtitle: "Envía un mensaje privado a los administradores.", confidentialInbox: "Bandeja confidencial", sentTitle: "Mensaje Enviado", sentDesc: (b) => `La respuesta aparecerá aquí y en @${b}.`, reference: "Referencia", sendAnother: "Enviar Otro", backToProfile: "Volver al Perfil", topic: "Tema", topics: { general: "General", tasks: "Tareas", offers: "Ofertas", withdrawal: "Retiros", account: "Cuenta", bug: "Error" }, subject: "Asunto", subjectPlaceholder: "Resumen breve...", message: "Mensaje", messagePlaceholder: "Escribe los detalles aquí...", sending: "Enviando...", sendBtn: "Enviar Mensaje", myTickets: "Mis Tickets", loadingTickets: "Cargando...", noTickets: "Aún no tienes tickets.", adminReply: "Respuesta del Admin", errSubjectMin: "Asunto mínimo 3 caracteres.", errMessageMin: "Mensaje mínimo 5 caracteres.", errSendFailed: "Error al enviar.", unableToSendTitle: "Error", statusLabels: { open: "Abierto", in_progress: "En progreso", resolved: "Resuelto", closed: "Cerrado" } },
  suspension: {
    titlePrefix: "Cuenta",
    titleSuspendedHighlight: "Suspendida",
    titleReviewPrefix: "Cuenta",
    titleReviewHighlight: "En Revisión",
    subtitleTemporary: "Tu cuenta Payvora fue restringida temporalmente por infracción de políticas.",
    subtitlePermanent: "Tu cuenta Payvora fue suspendida permanentemente por infracción de políticas.",
    subtitleUnderReview: "Tu cuenta está actualmente bajo revisión de seguridad.",
    detailsHeading: "Detalles de Suspensión",
    reviewHeading: "Detalles de Revisión",
    statusLabel: "Estado",
    statusSuspended: "Suspendida",
    statusPermanent: "Suspensión Permanente",
    statusUnderReview: "En Revisión",
    reasonLabel: "Motivo",
    typeLabel: "Tipo de Suspensión",
    typeTemporary: "Temporal",
    typePermanent: "Permanente",
    typeUnderReview: "En Revisión",
    durationLabel: "Duración",
    reviewDateLabel: "Fecha de Revisión",
    untilPrefix: (d) => `Hasta ${d}`,
    daysRemaining: (d) => `${d} Día${d === 1 ? "" : "s"}`,
    lessThanDay: "Menos de 24h",
    pendingReviewTiming: "Revisión Pendiente",
    appealEligibilityLabel: "Apelación",
    appealEligibleValue: "Elegible para Revisión",
    appealClosedValue: "Decisión Final · Sin Apelación",
    reviewStatusLabel: "Estado del Caso",
    reviewStatusPending: "Revisión de Seguridad Pendiente",
    reviewStatusSubmitted: "Enviada · En Revisión",
    reviewStatusInProgress: "En Investigación",
    reviewStatusReplied: "Respondida · Ver Soporte",
    caseIdLabel: "ID de Caso",
    needHelpTitle: "¿Necesitas Ayuda?",
    needHelpTemporary: "Si crees que esta restricción fue un error, contacta a soporte con tu Case ID.",
    needHelpPermanentAppeal: "Si crees que hubo un error, solicita una revisión con soporte.",
    needHelpPermanentClosed: "Esta decisión permanente es definitiva y no admite apelaciones.",
    needHelpUnderReview: "Nuestro equipo está revisando tu caso. Consulta el estado abajo.",
    contactSupportBtn: "Contactar Soporte",
    viewDetailsBtn: "Ver Detalles de Suspensión",
    securityFooter: "Seguridad de Cuenta Payvora",
    supportSheetTitle: "Contactar Soporte",
    supportSheetSubtitle: (c) => `Envía una solicitud de revisión para el Caso #${c}.`,
    appealDisabledTitle: "Apelaciones Cerradas",
    appealDisabledDesc: "Esta suspensión permanente es definitiva y no admite apelaciones.",
    appealSubjectDefault: (c) => `Solicitud de Revisión - #${c}`,
    subjectLabel: "Asunto",
    messageLabel: "Tu Mensaje",
    messagePlaceholder: "Explica por qué solicitas la revisión de esta medida...",
    sendAppealBtn: "Enviar Solicitud",
    sendingAppeal: "Enviando...",
    appealSubmittedTitle: "Solicitud Enviada",
    appealSubmittedDesc: (ref) => `Tu solicitud (${ref}) fue enviada a Soporte Payvora.`,
    yourRequests: "Tus Solicitudes",
    noRequestsYet: "Aún no hay solicitudes enviadas para este caso.",
    adminReplyLabel: "Respuesta del Admin",
    refreshStatusBtn: "Actualizar Estado",
    checkingStatus: "Verificando...",
    statusStillRestricted: "Tu cuenta sigue bajo restricción mientras se revisa.",
    modalDetailsTitle: "Detalles Completos",
    restrictedOnLabel: "Suspendida el",
    scheduledLiftLabel: "Fin / Revisión Programada",
    moderationNoteLabel: "Notas de Moderación",
    defaultNote: "Acceso restringido tras verificación de seguridad y cumplimiento.",
    restrictedFeaturesTitle: "Funciones Restringidas",
    restrictedFeaturesDesc: "Tareas, ofertas, check-in y retiros permanecen bloqueados hasta resolver el caso.",
    closeBtn: "Cerrar",
  },
});

const pt = makeTranslation({
  common: { back: "Voltar", cancel: "Cancelar", ok: "OK", retry: "Tentar novamente", refresh: "Atualizar", loading: "Carregando...", copy: "Copiar", copied: "Copiado!", earned: "Ganho", completed: "Concluído", pending: "Pendente", reasonPrefix: "Motivo:" },
  splash: { tagline: "Ganhe · Jogue · Saque", connectingTelegram: "Conectando ao Telegram", verifyingSession: "Verificando sessão", syncingWallet: "Sincronizando carteira", ready: "Pronto", slowNetwork: "Conexão lenta, ainda verificando...", retryConnection: "Tentar novamente", securedViaTelegram: "Protegido pelo Telegram" },
  gates: { vpnTitle: "Restrição de Segurança", vpnBody: "Acesso negado devido a VPN/Proxy. Desative a VPN e reabra.", authFailedTitle: "Falha na Autenticação", openAppTitle: "App Payvora Telegram", openAppBody: "Abra pelo bot oficial do Telegram para conectar com segurança.", retryVerification: "Tentar Novamente", verifying: "Verificando...", openInBot: (b) => `Abrir no @${b}`, authRequired: "Autenticação Necessária", restartFromBot: (e, b) => `${e}. Reinicie pelo @${b}.`, joinChannelTitle: "Entre no Canal Oficial", joinChannelBody: "Para liberar sua carteira Payvora e receber pagamentos, entre primeiro no nosso canal oficial.", joinHandle: (h) => `Entrar em @${h}`, step1Desc: "Toque em Entrar, inscreva-se e volte aqui", verifyMembership: "Verificar Inscrição", step2Desc: "Verificação instantânea ativa sua conta", verifyingMembership: "Verificando...", verifyContinue: "Verificar e Continuar", verifiedFooter: "Verificado via Telegram Bot API", notConfirmedErr: (h) => `Inscrição em @${h} não confirmada. Entre no canal e toque Verificar.` },
  nav: { home: "Início", offers: "Ofertas", tasks: "Tarefas", wallet: "Carteira", profile: "Perfil", telegramMember: "Membro Telegram", memberFallback: "Membro Payvora", openInboxUnread: (c) => `Notificações (${c} não lidas)`, openInbox: "Notificações" },
  alerts: { title: "Notificações", unreadLabel: (c) => `${c} não lida(s)`, syncedWithBot: (b) => `Sincronizado com @${b}`, inbox: "Caixa", preferences: "Preferências", markAllRead: "Ler todas", loading: "Carregando...", emptyTitle: "Sem notificações", emptyDesc: "Aprovações de tarefas, bônus e saques aparecerão aqui.", unreadTag: "Nova", justNow: "Agora", minsAgo: (m) => `há ${m}m`, hoursAgo: (h) => `há ${h}h`, catReferral: "Indicação", catTask: "Tarefa", catOffer: "Oferta", catSystem: "Sistema", prefsInfo: (b) => `Os alertas chegam aqui e no chat de @${b}.`, prefTgTitle: "Alertas no Bot", prefTgDesc: (b) => `Receba alertas direto em @${b}`, prefRefTitle: "Indicações", prefRefDesc: "Quando amigos entram ou geram comissão", prefTaskTitle: "Tarefas", prefTaskDesc: "Novas tarefas e aprovações", prefOfferTitle: "Ofertas e Pesquisas", prefOfferDesc: "Créditos de offerwalls e pesquisas", openBotChat: (b) => `Abrir Chat @${b}` },
  dashboard: { maintenanceDefault: "Manutenção programada. Saques pausados temporariamente.", availableBalance: "Saldo Disponível", offers: "Ofertas", tasks: "Tarefas", withdraw: "Sacar", friends: "Amigos", dailyCheckIn: "Check-In Diário", coinSingular: "Coin", coinPlural: "Coins", dailySubActive: (p) => `Resgate +${p} Coins a cada 24h`, dailySubPaused: "Check-in pausado", claim: "Resgatar", claiming: "Resgatando...", claimed: "Resgatado", paused: "Pausado", authReqTitle: "Login necessário", authReqMsg: (b) => `Abra o Payvora pelo @${b}.`, dailySuccessTitle: "Recompensa Resgatada!", dailySuccessMsg: (p, u) => `Você recebeu +${p} ${u} na sua carteira.`, dailyAlreadyMsg: "Você já resgatou hoje.", sessionExpiredTitle: "Sessão Expirada", sessionExpiredMsg: (b) => `Reinicie pelo @${b}.`, dailyErrMsg: "Tente mais tarde.", partnerOfferwalls: "Parceiros Offerwall", viewPartners: "Ver Todos", surveysBadge: "Pesquisas", paidSurveys: "Pesquisas Pagas", paidSurveysDesc: "Responda pesquisas e ganhe", openSurveyWalls: "Abrir Pesquisas", gamesAppsBadge: "Jogos e Apps", offerPartners: "Parceiros", offerPartnersDesc: "Jogos e tarefas MyLead", openOfferwalls: "Abrir Offerwalls", approvedTasks: "Aprovadas", pendingReview: "Em Análise", inviteTitle: "Convide e Ganhe", inviteBonus: (p) => `Ganhe ${p}% do lucro da Payvora em Coins!`, inviteFallback: "Compartilhe seu link e ganhe", inviteNow: "Convidar" },
  tasks: { tabs: { All: "Todas", Social: "Social", Reviews: "Avaliações", Apps: "Apps", "Sign Up": "Cadastro", Other: "Outros" }, searchPlaceholder: "Buscar tarefas...", searchAria: "Buscar tarefas", clearSearch: "Limpar", heroTitleLine1: "Complete Tarefas", heroTitleLine2: "Ganhe Mais!", heroSubtitle: "Siga canais e realize tarefas rápidas.", viewTasks: "Ver Tarefas", taskStats: "Estatísticas", myCompleted: "Concluídas", availableTasks: "Disponíveis", statCompleted: "Feitas", statEarned: "Ganho", statInReview: "Em Análise", tabAvailable: (n) => `Disponíveis (${n})`, tabPending: (n) => `Análise (${n})`, tabCompleted: (n) => `Feitas (${n})`, tabDeclined: (n) => `Recusadas (${n})`, declinedAlertTitle: (n) => `${n} tarefa(s) para reenviar`, declinedAlertSub: "Toque para enviar nova prova", loading: "Carregando...", noMatch: "Nenhuma tarefa encontrada.", resetFilters: "Limpar Filtros", allCaughtUp: "Tudo concluído!", allCaughtUpDesc: "Você já enviou todas as tarefas disponíveis.", viewPendingBtn: (n) => `Ver ${n} em Análise`, resubmitDeclinedBtn: (n) => `Reenviar ${n}`, noActiveTasks: "Sem tarefas no momento.", instant: "Instantânea", declinedResubmit: "Recusada · Reenviar", tapUploadProof: "Toque para enviar nova prova", slotsLeft: (a, t) => `${a}/${t} vagas`, inReviewCount: (n) => `${n} em análise`, awaitingReview: (n) => `${n} aguardando revisão`, pendingAmount: (c) => `+${c} pendente`, noPendingTitle: "Nada em Análise", noPendingDesc: "Seus envios aparecerão aqui.", submittedOn: (d) => `Enviado ${d}`, pendingReviewBadge: "Em Análise", completedCountLabel: (n) => `${n} concluída(s)`, totalEarnedLabel: (c) => `Total: +${c}`, noCompletedTitle: "Nenhuma concluída", noCompletedDesc: "Conclua tarefas para ganhar.", approvedBadge: "Aprovada", completedOn: (d) => `Concluída ${d}`, declinedBadge: "Recusada", reviewedOn: (d) => `Revisada ${d}`, tapFixResubmit: "Toque para corrigir", maxAttemptsReached: (m) => `Limite (${m}) atingido`, noLongerAccepting: "Não aceita mais envios" },
  taskDetails: { backToTasks: "Voltar às Tarefas", loadingDetails: "Carregando...", unavailableTitle: "Indisponível", unavailableDesc: "Tarefa não encontrada.", instantVerify: "Verificação Instantânea", slotsLeft: (r, m) => `${r}/${m} Vagas`, inReview: (n) => `${n} em análise`, minSuffix: (m) => `~${m} min`, instructions: "Instruções", autoStep1: "Toque em Abrir Canal e entre com sua conta.", autoStep2: "Volte e toque em Verificar e Resgatar.", autoStep3: "Crédito imediato — sem print.", manualStep1: "Abra o link e siga as instruções.", manualStep2: "Tire um print nítido da conclusão.", manualStep3: "Envie o print abaixo para análise.", openChannelGroup: "Abrir Canal / Grupo", openTaskLink: "Abrir Link", verifiedCredited: "Verificado e Creditado!", proofSubmitted: "Prova Enviada!", autoCreditedDesc: (c) => `+${c} adicionado ao saldo.`, manualSubmittedDesc: "Sua prova foi enviada para análise.", completedEarned: (c) => `Concluída · +${c}`, pendingReviewTitle: (c) => `Em Análise · +${c}`, submissionDeclined: "Envio Recusado", submittedOnNote: (d, n) => `Enviado em ${d}.${n ? ` Nota: ${n}` : ""}`, maxAttemptsDesc: (m) => `Limite de ${m} tentativas atingido.`, noSlotsResubmitDesc: "Sem vagas disponíveis.", browseAvailable: "Ver Disponíveis", slotsReservedMsg: (p) => `As ${p} vagas estão em análise.`, slotsFilledMsg: "Vagas preenchidas.", prevDeclined: "Envio Anterior Recusado", attemptOf: (c, m) => `Tentativa ${c} de ${m}`, fixIssueHint: "Corrija e envie novo print.", verifyingMembership: "Verificando...", verifyAndClaim: (c) => `Verificar e Resgatar +${c}`, yourTgUsername: "Seu @usuario Telegram", screenshotProof: "Print de Prova", tapSelectShot: "Selecionar imagem", fileFormatHint: "PNG, JPG, WebP até 5MB", submitting: "Enviando...", resubmitBtn: "Reenviar Prova", submitBtn: "Enviar Prova", errValidImage: "Use PNG, JPG ou WebP.", errImageSize: "Máximo 5MB.", errReopenTg: "Reabra no Telegram.", errInactive: "Tarefa inativa.", errCannotResubmit: "Reenvio indisponível.", errEnterUsername: "Informe seu usuário.", errAttachProof: "Anexe um print.", errSubmitFailed: "Falha ao enviar.", errVerifyFailed: "Verifique se entrou no canal.", optimizingProof: "Otimizando imagem...", uploadingProof: "Enviando print...", verifyingProof: "Verificando e enviando..." },
  offerwall: { earnMore: "Ganhe Mais", chooseOfferwall: "Escolha um Offerwall", chooseDesc: "Escolha um parceiro para começar a ganhar.", earnedLabel: (c) => `Ganho: ${c}`, completedLabel: (n) => `${n} concluídas`, vpnDetectedTitle: "VPN/Proxy Detectado", vpnDetectedDesc: "Desative a VPN e tente novamente.", partnersTitle: "Parceiros", activityTitle: "Minha Atividade", partnersSub: "Complete ofertas confiáveis e ganhe.", activitySub: "Acompanhe seus ganhos e postbacks.", activityBtn: "Atividade", partnersBtn: "Parceiros", showingCategory: (c) => `Categoria: ${c}`, showAll: "Mostrar Todos", reportTitle: "Reportar Recompensa", reportDesc: "Informe data e nível concluído (mín. 10 caracteres).", reportPlaceholder: "Descreva a etapa concluída...", submitting: "Enviando...", submitReview: "Enviar", reloadTitle: "Recarregar", openBrowserTitle: "Abrir fora", connectingTo: (n) => `Conectando a ${n}...`, authReqMsg: (b) => `Abra via @${b}.`, historyUnavailTitle: "Indisponível", historyUnavailMsg: "Erro ao carregar histórico.", ticketSubmittedTitle: "Ticket Enviado", ticketSubmittedMsg: (b) => `Atualização será enviada via @${b}.`, couldNotSubmitTitle: "Erro", tryAgainMsg: "Tente novamente.", trustedPartner: "Parceiro Verificado", comingSoon: "Em breve", openBtn: "Abrir", soonBtn: "Em breve", noMatchTitle: "Sem correspondência", noPartnersTitle: "Sem parceiros", noMatchDesc: "Nenhum parceiro encontrado.", noPartnersDesc: "Indisponível no momento.", showAllPartners: "Mostrar Todos", noActivityTitle: "Sem atividade", noActivityDesc: "Abra um parceiro para começar.", partnerCompletions: "Ofertas Concluídas", offerProgress: "Progresso", rewardTickets: "Tickets de Suporte", missingRewardBtn: "Falta recompensa?", replyPrefix: "Resposta:", partnerFallbackDesc: "Complete ofertas e ganhe.", partnerFallbackHighlight: "Verificado", partnerFallbackRegion: "Global", partnerCopy: { mylead: { description: "Instale apps e responda pesquisas.", highlight: "Altos Ganhos", region: "Global" }, ayet: { description: "Jogue e ganhe recompensas.", highlight: "Melhores Ofertas", region: "Mundial" }, lootably: { description: "Apps, jogos e bônus.", highlight: "Top", region: "Global" }, torox: { description: "Complete ofertas e lucre mais.", highlight: "Premium", region: "Global" }, adgate: { description: "Ofertas rápidas e fáceis.", highlight: "Confiável", region: "Global" }, cpx: { description: "Pesquisas com crédito imediato.", highlight: "Instantâneo", region: "Global" }, tapjoy: { description: "Jogue e ganhe Coins.", highlight: "Jogos", region: "Global" } }, statusLabels: { completed: "Concluído", credited: "Concluído", resolved: "Resolvido", pending: "Pendente", investigating: "Analisando", open: "Aberto", reversed: "Estornado", failed: "Falhou", rejected: "Recusado", started: "Iniciado" } },
  wallet: { payvoraBalance: "Saldo Payvora", suspended: "Conta Suspensa", verifiedPayout: "Conta Verificada", withdrawFunds: "Sacar Fundos", historyTab: (n) => `Histórico (${n})`, pausedTitle: "Saques Pausados", maintDefault: "Manutenção programada.", pausedDefault: "Saques temporariamente pausados.", selectMethod: "Método de Saque", minBadge: (u) => `Mín $${u}`, noMethods: "Sem métodos ativos.", stablecoin: "Stablecoin", methodDesc: { usdt: "Saque direto USDT TRC20", usdt_bep20: "Saque direto BNB Smart Chain (BEP20)", trx: "Saque direto para carteira TRON" }, amountLabel: "Valor ($)", maxBtn: "MÁX", addressLabels: { usdt: "Endereço USDT (TRC20)", usdt_bep20: "Endereço USDT (BEP20 / BSC)", trx: "Endereço TRON (TRX)" }, processing: "Processando...", pausedBtn: "Pausado", requestPayout: "Solicitar Saque", txHistory: "Histórico", loadingHistory: "Carregando...", noTxYet: "Sem transações ainda.", advRefComm: "Comissão Anunciante", advRefRev: "Estorno Anunciante", showMore: (n) => `Ver Mais (${n})`, securityNotice: (u, c) => `Pagamentos revisados em até 24h. Mínimo $${u} (${c}).`, errAddressEmpty: "Informe o endereço.", errTrc20: "Endereço TRON inválido (inicia com 'T', 34 chars).", errBep20: "Endereço BEP20 inválido (inicia com '0x', 42 chars).", authReqMsg: (b) => `Abra via @${b}.`, selectMethodTitle: "Método", selectMethodMsg: "Escolha um método.", minAmountTitle: "Valor Mínimo", minAmountMsg: (u) => `Mínimo $${u}.`, insuffTitle: "Saldo Insuficiente", insuffMsg: (u) => `Seu saldo é $${u}.`, invalidAddrTitle: "Endereço Inválido", wdSubmittedTitle: "Saque Enviado!", wdSubmittedMsg: (u, m) => `Saque de $${u} via ${m} enviado.`, wdFailedTitle: "Falha", wdFailedMsg: "Verifique saldo e endereço.", statusLabels: { pending: "Pendente", processing: "Processando", completed: "Concluído", approved: "Aprovado", paid: "Pago", rejected: "Recusado", reversed: "Estornado", failed: "Falhou" } },
  referrals: { inviteTitle: "Convide Amigos e Ganhe", inviteDesc: (w) => `Ganhe ${w}% do lucro da Payvora na hora em Coins quando amigos convidados concluírem tarefas ou ofertas.`, invitePausedDesc: "Bônus pausados.", inviteFriendsBtn: "Convidar", copyLinkBtn: "Copiar Link", friendsInvited: "Convidados", offerwallCommission: "Ganhos de Indicação", myReferralsTitle: (n) => `Minhas Indicações (${n})`, loadingReferrals: "Carregando...", noReferralsYet: "Compartilhe seu link para começar!", joinedDate: (d) => `Entrou ${d}`, showMore: (n) => `Ver Mais (${n})`, shareMessage: "Entre no Payvora e ganhe completando ofertas e pesquisas!", earnedFromFriend: "Ganho", accruingRemainder: (c) => `Acumulando: ${c} Coins (credita ao atingir 0.1 Coins)`, pendingAdvBonus: (c) => `Comissão de anunciante pendente: +${c}` },
  profile: { memberFallback: "Membro Payvora", tgIdPrefix: "Telegram ID:", notConnected: "Desconectado", active: "Ativo", suspended: "Suspenso", channelVerified: "Canal Verificado", verificationPending: "Pendente", accountId: "ID da Conta", walletBalance: "Saldo", languageTitle: "Idioma do App e Bot", languageSubtitle: "Sincronizado com o Bot", languageSyncedHint: (b) => `Aplica no App e @${b}`, languageSavedMsg: (l) => `Idioma alterado para ${l}`, inviteTitle: "Convide e Ganhe", inviteSubActive: (p) => `${p}% do lucro em Coins`, inviteSubPaused: "Histórico de indicações", wdHistoryTitle: "Histórico de Saques", wdHistorySub: "Transações e comprovantes", communityTitle: "Comunidade Telegram", communitySub: "Novidades e bônus", alertsTitle: "Alertas do Bot", alertsSub: (b) => `Gerenciar alertas de @${b}`, supportTitle: "Ajuda e Suporte", supportSub: "Mensagem privada ao suporte" },
  support: { title: "Ajuda e Suporte", subtitle: "Envie mensagem privada aos administradores.", confidentialInbox: "Caixa confidencial", sentTitle: "Mensagem Enviada", sentDesc: (b) => `A resposta aparecerá aqui e no @${b}.`, reference: "Referência", sendAnother: "Enviar Outra", backToProfile: "Voltar ao Perfil", topic: "Assunto", topics: { general: "Geral", tasks: "Tarefas", offers: "Ofertas", withdrawal: "Saque", account: "Conta", bug: "Erro" }, subject: "Título", subjectPlaceholder: "Resumo breve...", message: "Mensagem", messagePlaceholder: "Escreva sua mensagem...", sending: "Enviando...", sendBtn: "Enviar", myTickets: "Meus Tickets", loadingTickets: "Carregando...", noTickets: "Nenhum ticket enviado.", adminReply: "Resposta", errSubjectMin: "Mínimo 3 caracteres.", errMessageMin: "Mínimo 5 caracteres.", errSendFailed: "Falha ao enviar.", unableToSendTitle: "Erro", statusLabels: { open: "Aberto", in_progress: "Em andamento", resolved: "Resolvido", closed: "Fechado" } },
  suspension: {
    titlePrefix: "Conta",
    titleSuspendedHighlight: "Suspensa",
    titleReviewPrefix: "Conta",
    titleReviewHighlight: "Em Análise",
    subtitleTemporary: "Sua conta Payvora foi restringida temporariamente devido a uma violação de política.",
    subtitlePermanent: "Sua conta Payvora foi suspensa permanentemente devido a uma violação de política.",
    subtitleUnderReview: "Sua conta está atualmente em análise de segurança pela nossa equipe.",
    detailsHeading: "Detalhes da Suspensão",
    reviewHeading: "Detalhes da Análise",
    statusLabel: "Status",
    statusSuspended: "Suspensa",
    statusPermanent: "Suspensão Permanente",
    statusUnderReview: "Em Análise",
    reasonLabel: "Motivo",
    typeLabel: "Tipo de Suspensão",
    typeTemporary: "Temporária",
    typePermanent: "Permanente",
    typeUnderReview: "Em Análise",
    durationLabel: "Duração",
    reviewDateLabel: "Data de Revisão",
    untilPrefix: (d) => `Até ${d}`,
    daysRemaining: (d) => `${d} Dia${d === 1 ? "" : "s"}`,
    lessThanDay: "Menos de 24h",
    pendingReviewTiming: "Aguardando Análise",
    appealEligibilityLabel: "Elegibilidade de Recurso",
    appealEligibleValue: "Recurso Permitido",
    appealClosedValue: "Decisão Final · Sem Recurso",
    reviewStatusLabel: "Status do Pedido",
    reviewStatusPending: "Verificação Pendente",
    reviewStatusSubmitted: "Enviado · Em Análise",
    reviewStatusInProgress: "Em Investigação",
    reviewStatusReplied: "Respondido · Veja Abaixo",
    caseIdLabel: "ID do Caso",
    needHelpTitle: "Precisa de Ajuda?",
    needHelpTemporary: "Se achar que houve engano, contate nosso suporte informando seu Case ID para solicitar revisão.",
    needHelpPermanentAppeal: "Se achar que a decisão foi um erro, você pode solicitar uma revisão ao suporte.",
    needHelpPermanentClosed: "Esta decisão permanente é definitiva e não aceita novos recursos.",
    needHelpUnderReview: "Nossa equipe está analisando seu caso. Acompanhe o status e respostas abaixo.",
    contactSupportBtn: "Contatar Suporte",
    viewDetailsBtn: "Ver Detalhes da Suspensão",
    securityFooter: "Segurança da Conta Payvora",
    supportSheetTitle: "Contatar Suporte",
    supportSheetSubtitle: (c) => `Envie um pedido de análise referente ao Caso #${c}.`,
    appealDisabledTitle: "Recursos Encerrados",
    appealDisabledDesc: "Esta suspensão permanente é definitiva e não aceita novas contestações.",
    appealSubjectDefault: (c) => `Pedido de Revisão - #${c}`,
    subjectLabel: "Assunto",
    messageLabel: "Sua Mensagem",
    messagePlaceholder: "Explique detalhadamente o motivo do seu pedido de revisão...",
    sendAppealBtn: "Enviar Pedido",
    sendingAppeal: "Enviando...",
    appealSubmittedTitle: "Pedido Enviado",
    appealSubmittedDesc: (ref) => `Sua solicitação (${ref}) foi enviada ao Suporte Payvora.`,
    yourRequests: "Seus Pedidos",
    noRequestsYet: "Nenhum pedido enviado para este caso ainda.",
    adminReplyLabel: "Resposta do Admin",
    refreshStatusBtn: "Atualizar Status",
    checkingStatus: "Verificando...",
    statusStillRestricted: "Sua conta continua restrita durante a análise.",
    modalDetailsTitle: "Detalhes Completos",
    restrictedOnLabel: "Restringida em",
    scheduledLiftLabel: "Término / Revisão",
    moderationNoteLabel: "Notas da Moderação",
    defaultNote: "O acesso foi restringido após revisão de segurança e conformidade.",
    restrictedFeaturesTitle: "Recursos Restritos",
    restrictedFeaturesDesc: "Tarefas, ofertas, check-in e saques ficam pausados até a resolução do caso.",
    closeBtn: "Fechar",
  },
});

const hi = makeTranslation({
  common: { back: "वापस", cancel: "रद्द करें", ok: "ठीक है", retry: "पुनः प्रयास", refresh: "रीफ़्रेश", loading: "लोड हो रहा है...", copy: "कॉपी करें", copied: "कॉपी हो गया!", earned: "कमाया", completed: "पूर्ण", pending: "लंबित", reasonPrefix: "कारण:" },
  splash: { tagline: "कमाएं · खेलें · निकालें", connectingTelegram: "Telegram से जुड़ रहे हैं", verifyingSession: "सत्र सत्यापित हो रहा है", syncingWallet: "वॉलेट सिंक हो रहा है", ready: "तैयार", slowNetwork: "नेटवर्क धीमा है, प्रतीक्षा करें...", retryConnection: "पुनः प्रयास करें", securedViaTelegram: "Telegram द्वारा सुरक्षित" },
  gates: { vpnTitle: "सुरक्षा प्रतिबंध", vpnBody: "VPN या Proxy के कारण एक्सेस अवरुद्ध है। कृपया VPN बंद करें और पुनः खोलें।", authFailedTitle: "सत्यापन विफल", openAppTitle: "Payvora Telegram ऐप", openAppBody: "सुरक्षित लॉगिन के लिए आधिकारिक Telegram बॉट से ऐप खोलें।", retryVerification: "पुनः प्रयास", verifying: "सत्यापित हो रहा है...", openInBot: (b) => `@${b} में खोलें`, authRequired: "लॉगिन आवश्यक", restartFromBot: (e, b) => `${e}। @${b} से पुनः खोलें।`, joinChannelTitle: "आधिकारिक चैनल से जुड़ें", joinChannelBody: "Payvora वॉलेट अनलॉक करने और भुगतान अपडेट पाने के लिए पहले हमारे आधिकारिक चैनल से जुड़ें।", joinHandle: (h) => `@${h} से जुड़ें`, step1Desc: "नीचे क्लिक करें, चैनल जॉइन करें और वापस आएं", verifyMembership: "सदस्यता जांचें", step2Desc: "तुरंत सर्वर जांच आपका खाता सक्रिय करेगी", verifyingMembership: "जांच हो रही है...", verifyContinue: "सत्यापित करें और आगे बढ़ें", verifiedFooter: "Telegram Bot API द्वारा सत्यापित", notConfirmedErr: (h) => `@${h} में सदस्यता अभी पक्की नहीं हुई। चैनल जॉइन करें और पुनः प्रयास करें।` },
  nav: { home: "होम", offers: "ऑफ़र", tasks: "टास्क", wallet: "वॉलेट", profile: "प्रोफ़ाइल", telegramMember: "Telegram सदस्य", memberFallback: "Payvora सदस्य", openInboxUnread: (c) => `सूचनाएं (${c} अपठित)`, openInbox: "सूचनाएं खोलें" },
  alerts: { title: "सूचनाएं", unreadLabel: (c) => `${c} अपठित`, syncedWithBot: (b) => `@${b} से सिंक`, inbox: "इनबॉक्स", preferences: "सेटिंग्स", markAllRead: "सभी पढ़ा चिह्नित करें", loading: "लोड हो रहा है...", emptyTitle: "अभी कोई सूचना नहीं", emptyDesc: "टास्क स्वीकृति, रेफ़रल बोनस और निकासी अपडेट यहां दिखेंगे।", unreadTag: "नया", justNow: "अभी", minsAgo: (m) => `${m} मि पहले`, hoursAgo: (h) => `${h} घं पहले`, catReferral: "रेफ़रल", catTask: "टास्क", catOffer: "ऑफ़र", catSystem: "सिस्टम", prefsInfo: (b) => `अलर्ट यहां और @${b} चैट में भेजे जाते हैं।`, prefTgTitle: "बॉट चैट अलर्ट", prefTgDesc: (b) => `@${b} चैट में सभी सूचनाएं पाएं`, prefRefTitle: "रेफ़रल अलर्ट", prefRefDesc: "दोस्तों के जुड़ने या कमीशन पर अलर्ट", prefTaskTitle: "टास्क अलर्ट", prefTaskDesc: "नए टास्क और स्वीकृति अलर्ट", prefOfferTitle: "ऑफ़र अलर्ट", prefOfferDesc: "ऑफ़र और सर्वे रिवॉर्ड क्रेडिट होने पर", openBotChat: (b) => `@${b} चैट खोलें` },
  dashboard: { maintenanceDefault: "रखरखाव जारी है। निकासी अस्थायी रूप से रुकी है।", availableBalance: "उपलब्ध बैलेंस", offers: "ऑफ़र", tasks: "टास्क", withdraw: "निकासी", friends: "मित्र", dailyCheckIn: "दैनिक चेक-इन", coinSingular: "Coin", coinPlural: "Coins", dailySubActive: (p) => `हर 24 घंटे में +${p} Coins पाएं`, dailySubPaused: "दैनिक चेक-इन अस्थायी रूप से रुका है", claim: "लें", claiming: "प्रक्रिया...", claimed: "लिया गया", paused: "रुका", authReqTitle: "लॉगिन आवश्यक", authReqMsg: (b) => `कृपया @${b} से खोलें।`, dailySuccessTitle: "दैनिक इनाम मिला!", dailySuccessMsg: (p, u) => `आपके वॉलेट में +${p} ${u} जोड़े गए।`, dailyAlreadyMsg: "आज का इनाम पहले ही लिया जा चुका है।", sessionExpiredTitle: "सत्र समाप्त", sessionExpiredMsg: (b) => `@${b} से पुनः खोलें।`, dailyErrMsg: "बाद में प्रयास करें।", partnerOfferwalls: "पार्टनर ऑफ़रवॉल", viewPartners: "सभी देखें", surveysBadge: "सर्वे", paidSurveys: "पेड सर्वे", paidSurveysDesc: "सर्वे पूरा करें और कमाएं", openSurveyWalls: "सर्वे खोलें", gamesAppsBadge: "गेम्स और ऐप्स", offerPartners: "ऑफ़र पार्टनर्स", offerPartnersDesc: "MyLead और गेम टास्क", openOfferwalls: "ऑफ़रवॉल खोलें", approvedTasks: "स्वीकृत टास्क", pendingReview: "समीक्षा में", inviteTitle: "मित्रों को बुलाएं और कमाएं", inviteBonus: (p) => `Payvora के लाभ का ${p}% Coins में कमाएं!`, inviteFallback: "अपना लिंक साझा करें", inviteNow: "आमंत्रित करें" },
  tasks: { tabs: { All: "सभी", Social: "सोशल", Reviews: "समीक्षा", Apps: "ऐप्स", "Sign Up": "साइन अप", Other: "अन्य" }, searchPlaceholder: "टास्क खोजें...", searchAria: "टास्क खोजें", clearSearch: "साफ़ करें", heroTitleLine1: "टास्क पूरे करें", heroTitleLine2: "अधिक कमाएं!", heroSubtitle: "आसान टास्क पूरे करके असली इनाम पाएं।", viewTasks: "टास्क देखें", taskStats: "टास्क आंकड़े", myCompleted: "मेरे पूर्ण", availableTasks: "उपलब्ध", statCompleted: "पूर्ण", statEarned: "कमाई", statInReview: "समीक्षा में", tabAvailable: (n) => `उपलब्ध (${n})`, tabPending: (n) => `लंबित (${n})`, tabCompleted: (n) => `पूर्ण (${n})`, tabDeclined: (n) => `अस्वीकृत (${n})`, declinedAlertTitle: (n) => `${n} अस्वीकृत टास्क पुनः भेजें`, declinedAlertSub: "नया स्क्रीनशॉट अपलोड करने के लिए टैप करें", loading: "लोड हो रहा है...", noMatch: "कोई टास्क नहीं मिला।", resetFilters: "फ़िल्टर हटाएं", allCaughtUp: "सब पूरा!", allCaughtUpDesc: "आपने सभी उपलब्ध टास्क जमा कर दिए हैं।", viewPendingBtn: (n) => `${n} लंबित देखें`, resubmitDeclinedBtn: (n) => `${n} पुनः भेजें`, noActiveTasks: "अभी कोई सक्रिय टास्क नहीं है।", instant: "तुरंत", declinedResubmit: "अस्वीकृत · पुनः भेजें", tapUploadProof: "नया प्रमाण अपलोड करें", slotsLeft: (a, t) => `${a}/${t} स्लॉट शेष`, inReviewCount: (n) => `${n} समीक्षा में`, awaitingReview: (n) => `${n} समीक्षा की प्रतीक्षा में`, pendingAmount: (c) => `+${c} लंबित`, noPendingTitle: "कोई लंबित टास्क नहीं", noPendingDesc: "जमा किए गए टास्क यहां दिखेंगे।", submittedOn: (d) => `जमा ${d}`, pendingReviewBadge: "समीक्षा में", completedCountLabel: (n) => `${n} पूर्ण`, totalEarnedLabel: (c) => `कुल कमाई: +${c}`, noCompletedTitle: "अभी कोई पूर्ण टास्क नहीं", noCompletedDesc: "टास्क पूरे करें और कमाएं।", approvedBadge: "स्वीकृत", completedOn: (d) => `पूर्ण ${d}`, declinedBadge: "अस्वीकृत", reviewedOn: (d) => `समीक्षित ${d}`, tapFixResubmit: "सुधारें और पुनः भेजें", maxAttemptsReached: (m) => `अधिकतम सीमा (${m}) पूर्ण`, noLongerAccepting: "अब सबमिशन स्वीकार नहीं" },
  taskDetails: { backToTasks: "टास्क पर वापस", loadingDetails: "लोड हो रहा है...", unavailableTitle: "अनुपलब्ध", unavailableDesc: "टास्क सक्रिय नहीं है।", instantVerify: "तुरंत जांच", slotsLeft: (r, m) => `${r}/${m} स्लॉट`, inReview: (n) => `${n} समीक्षा में`, minSuffix: (m) => `~${m} मि`, instructions: "निर्देश", autoStep1: "नीचे क्लिक करके चैनल से जुड़ें।", autoStep2: "वापस आएं और तुरंत सत्यापित करें।", autoStep3: "इनाम तुरंत वॉलेट में आएगा।", manualStep1: "लिंक खोलें और नियम पूरे करें।", manualStep2: "स्पष्ट स्क्रीनशॉट लें।", manualStep3: "नीचे स्क्रीनशॉट अपलोड करें।", openChannelGroup: "चैनल / ग्रुप खोलें", openTaskLink: "टास्क लिंक खोलें", verifiedCredited: "सत्यापित और क्रेडिट!", proofSubmitted: "प्रमाण भेजा गया!", autoCreditedDesc: (c) => `+${c} वॉलेट में जोड़ा गया।`, manualSubmittedDesc: "आपका प्रमाण समीक्षा में है।", completedEarned: (c) => `पूर्ण · +${c}`, pendingReviewTitle: (c) => `समीक्षा में · +${c}`, submissionDeclined: "अस्वीकृत", submittedOnNote: (d, n) => `जमा ${d}.${n ? ` नोट: ${n}` : ""}`, maxAttemptsDesc: (m) => `${m} प्रयास पूरे।`, noSlotsResubmitDesc: "कोई स्लॉट खाली नहीं।", browseAvailable: "उपलब्ध देखें", slotsReservedMsg: (p) => `शेष ${p} स्लॉट समीक्षा में हैं।`, slotsFilledMsg: "सभी स्लॉट भर चुके हैं।", prevDeclined: "पिछला सबमिशन अस्वीकृत", attemptOf: (c, m) => `प्रयास ${c} / ${m}`, fixIssueHint: "नया स्क्रीनशॉट अपलोड करें।", verifyingMembership: "जांच हो रही है...", verifyAndClaim: (c) => `सत्यापित करें +${c}`, yourTgUsername: "आपका Telegram यूज़रनेम", screenshotProof: "स्क्रीनशॉट प्रमाण", tapSelectShot: "इमेज चुनें", fileFormatHint: "PNG, JPG, WebP (अधिकतम 5MB)", submitting: "भेज रहे हैं...", resubmitBtn: "पुनः भेजें", submitBtn: "जमा करें", errValidImage: "सही इमेज चुनें।", errImageSize: "5MB से कम।", errReopenTg: "Telegram में खोलें।", errInactive: "टास्क बंद है।", errCannotResubmit: "पुनः नहीं भेज सकते।", errEnterUsername: "यूज़रनेम डालें।", errAttachProof: "स्क्रीनशॉट लगाएं।", errSubmitFailed: "त्रुटि हुई।", errVerifyFailed: "चैनल जॉइन करके पुनः प्रयास करें।", optimizingProof: "इमेज छोटी की जा रही है...", uploadingProof: "प्रमाण अपलोड हो रहा है...", verifyingProof: "सत्यापित और जमा हो रहा है..." },
  offerwall: { earnMore: "अधिक कमाएं", chooseOfferwall: "ऑफ़रवॉल चुनें", chooseDesc: "कमाई शुरू करने के लिए पार्टनर चुनें।", earnedLabel: (c) => `कमाया: ${c}`, completedLabel: (n) => `${n} पूर्ण`, vpnDetectedTitle: "VPN/Proxy मिला", vpnDetectedDesc: "VPN बंद करके पुनः प्रयास करें।", partnersTitle: "पार्टनर्स", activityTitle: "मेरी गतिविधि", partnersSub: "विश्वसनीय पार्टनर्स से कमाएं।", activitySub: "पूर्ण ऑफ़र और रिवॉर्ड देखें।", activityBtn: "गतिविधि", partnersBtn: "पार्टनर्स", showingCategory: (c) => `श्रेणी: ${c}`, showAll: "सभी दिखाएं", reportTitle: "गायब इनाम की रिपोर्ट", reportDesc: "तारीख और चरण लिखें (कम से कम 10 अक्षर)।", reportPlaceholder: "विवरण लिखें...", submitting: "भेज रहे हैं...", submitReview: "भेजें", reloadTitle: "रीलोड", openBrowserTitle: "ब्राउज़र में खोलें", connectingTo: (n) => `${n} से जुड़ रहे हैं...`, authReqMsg: (b) => `@${b} से खोलें।`, historyUnavailTitle: "अनुपलब्ध", historyUnavailMsg: "लोड नहीं हो सका।", ticketSubmittedTitle: "टिकट भेजा गया", ticketSubmittedMsg: (b) => `@${b} पर अपडेट मिलेगा।`, couldNotSubmitTitle: "त्रुटि", tryAgainMsg: "पुनः प्रयास करें।", trustedPartner: "विश्वसनीय", comingSoon: "जल्द आ रहा है", openBtn: "खोलें", soonBtn: "जल्द", noMatchTitle: "कोई मेल नहीं", noPartnersTitle: "कोई पार्टनर नहीं", noMatchDesc: "कोई पार्टनर नहीं मिला।", noPartnersDesc: "फिलहाल छिपा है।", showAllPartners: "सभी दिखाएं", noActivityTitle: "कोई गतिविधि नहीं", noActivityDesc: "शुरू करने के लिए पार्टनर खोलें।", partnerCompletions: "पूर्ण ऑफ़र", offerProgress: "प्रगति", rewardTickets: "सपोर्ट टिकट", missingRewardBtn: "इनाम नहीं मिला?", replyPrefix: "उत्तर:", partnerFallbackDesc: "ऑफ़र पूरे करें और कमाएं।", partnerFallbackHighlight: "सत्यापित", partnerFallbackRegion: "वैश्विक", partnerCopy: { mylead: { description: "ऐप्स और सर्वे पूरे करें।", highlight: "उच्च इनाम", region: "वैश्विक" }, ayet: { description: "गेम्स और टास्क से कमाएं।", highlight: "बेहतरीन", region: "वैश्विक" }, lootably: { description: "ऐप्स, गेम्स और इनाम।", highlight: "शीर्ष", region: "वैश्विक" }, torox: { description: "ऑफ़र से आय बढ़ाएं।", highlight: "प्रीमियम", region: "वैश्विक" }, adgate: { description: "आसान ऑफ़र पूरे करें।", highlight: "विश्वसनीय", region: "वैश्विक" }, cpx: { description: "तुरंत क्रेडिट वाले सर्वे।", highlight: "तुरंत", region: "वैश्विक" }, tapjoy: { description: "गेम्स खेलकर Coins कमाएं।", highlight: "गेम्स", region: "वैश्विक" } }, statusLabels: { completed: "पूर्ण", credited: "पूर्ण", resolved: "हल", pending: "लंबित", investigating: "जांच में", open: "खुला", reversed: "वापस", failed: "विफल", rejected: "अस्वीकृत", started: "शुरू" } },
  wallet: { payvoraBalance: "Payvora बैलेंस", suspended: "खाता निलंबित", verifiedPayout: "सत्यापित खाता", withdrawFunds: "पैसे निकालें", historyTab: (n) => `इतिहास (${n})`, pausedTitle: "निकासी रुकी है", maintDefault: "रखरखाव चल रहा है।", pausedDefault: "निकासी अस्थायी रूप से बंद है।", selectMethod: "भुगतान तरीका चुनें", minBadge: (u) => `न्यूनतम $${u}`, noMethods: "कोई तरीका उपलब्ध नहीं।", stablecoin: "स्टेबलकॉइन", methodDesc: { usdt: "सीधे USDT TRC20 में भुगतान", usdt_bep20: "BNB Smart Chain (BEP20) पर भुगतान", trx: "सीधे TRON (TRX) वॉलेट में" }, amountLabel: "राशि ($)", maxBtn: "अधिकतम", addressLabels: { usdt: "USDT (TRC20) पता", usdt_bep20: "USDT (BEP20) पता", trx: "TRON (TRX) पता" }, processing: "प्रक्रिया...", pausedBtn: "बंद", requestPayout: "निकासी अनुरोध", txHistory: "लेन-देन इतिहास", loadingHistory: "लोड हो रहा है...", noTxYet: "अभी कोई लेन-देन नहीं।", advRefComm: "विज्ञापनदाता रेफ़रल कमीशन", advRefRev: "रेफ़रल रिवर्सल", showMore: (n) => `और देखें (${n})`, securityNotice: (u, c) => `24 घंटे में समीक्षा। न्यूनतम $${u} (${c})।`, errAddressEmpty: "पता दर्ज करें।", errTrc20: "सही TRON पता ('T' से शुरू, 34 अक्षर) डालें।", errBep20: "सही BEP20 पता ('0x' से शुरू, 42 अक्षर) डालें।", authReqMsg: (b) => `@${b} से खोलें।`, selectMethodTitle: "तरीका चुनें", selectMethodMsg: "भुगतान तरीका चुनें।", minAmountTitle: "न्यूनतम राशि", minAmountMsg: (u) => `न्यूनतम $${u} है।`, insuffTitle: "अपर्याप्त बैलेंस", insuffMsg: (u) => `बैलेंस $${u} है।`, invalidAddrTitle: "अमान्य पता", wdSubmittedTitle: "अनुरोध भेजा गया!", wdSubmittedMsg: (u, m) => `$${u} (${m}) समीक्षा के लिए भेजा गया।`, wdFailedTitle: "विफल", wdFailedMsg: "बैलेंस और पता जांचें।", statusLabels: { pending: "लंबित", processing: "प्रक्रिया में", completed: "पूर्ण", approved: "स्वीकृत", paid: "भुगतान", rejected: "अस्वीकृत", reversed: "वापस", failed: "विफल" } },
  referrals: { inviteTitle: "मित्रों को बुलाएं और कमाएं", inviteDesc: (w) => `जब आपके मित्र टास्क या ऑफ़र पूरा करें, तो Payvora के मुनाफे का ${w}% तुरंत Coins में पाएं।`, invitePausedDesc: "रेफ़रल बोनस अस्थायी रूप से बंद है।", inviteFriendsBtn: "आमंत्रित करें", copyLinkBtn: "लिंक कॉपी करें", friendsInvited: "मित्र", offerwallCommission: "रेफ़रल कमाई", myReferralsTitle: (n) => `मेरे रेफ़रल (${n})`, loadingReferrals: "लोड हो रहा है...", noReferralsYet: "अभी कोई रेफ़रल नहीं। लिंक साझा करें!", joinedDate: (d) => `जुड़े ${d}`, showMore: (n) => `और देखें (${n})`, shareMessage: "Payvora से जुड़ें और आसान टास्क से कमाएं!", earnedFromFriend: "कमाई", accruingRemainder: (c) => `संचित शेष: ${c} Coins (0.1 Coins पर जमा होगा)`, pendingAdvBonus: (c) => `विज्ञापनदाता बोनस लंबित: +${c}` },
  profile: { memberFallback: "Payvora सदस्य", tgIdPrefix: "Telegram ID:", notConnected: "कनेक्ट नहीं", active: "सक्रिय", suspended: "निलंबित", channelVerified: "चैनल सत्यापित", verificationPending: "लंबित", accountId: "खाता ID", walletBalance: "वॉलेट बैलेंस", languageTitle: "ऐप और बॉट भाषा", languageSubtitle: "बॉट के साथ सिंक", languageSyncedHint: (b) => `ऐप और @${b} पर लागू`, languageSavedMsg: (l) => `भाषा ${l} में बदली गई`, inviteTitle: "मित्रों को बुलाएं", inviteSubActive: (p) => `लाभ का ${p}% Coins में पाएं`, inviteSubPaused: "रेफ़रल इतिहास", wdHistoryTitle: "निकासी इतिहास", wdHistorySub: "लेन-देन देखें", communityTitle: "Telegram समुदाय", communitySub: "ताज़ा अपडेट और बोनस", alertsTitle: "बॉट सूचनाएं", alertsSub: (b) => `@${b} अलर्ट प्रबंधित करें`, supportTitle: "सहायता और समर्थन", supportSub: "एडमिन को संदेश भेजें" },
  support: { title: "सहायता और समर्थन", subtitle: "Payvora एडमिन को निजी संदेश भेजें।", confidentialInbox: "गोपनीय एडमिन इनबॉक्स", sentTitle: "संदेश भेजा गया", sentDesc: (b) => `जवाब यहीं और @${b} पर दिखेगा।`, reference: "संदर्भ", sendAnother: "और भेजें", backToProfile: "प्रोफ़ाइल पर वापस", topic: "विषय", topics: { general: "सामान्य", tasks: "टास्क", offers: "ऑफ़र", withdrawal: "निकासी", account: "खाता", bug: "बग" }, subject: "शीर्षक", subjectPlaceholder: "संक्षिप्त सारांश...", message: "संदेश", messagePlaceholder: "विवरण लिखें...", sending: "भेज रहे हैं...", sendBtn: "संदेश भेजें", myTickets: "मेरे टिकट", loadingTickets: "लोड हो रहा है...", noTickets: "कोई टिकट नहीं।", adminReply: "एडमिन उत्तर", errSubjectMin: "कम से कम 3 अक्षर लिखें।", errMessageMin: "कम से कम 5 अक्षर लिखें।", errSendFailed: "भेजने में त्रुटि।", unableToSendTitle: "त्रुटि", statusLabels: { open: "खुला", in_progress: "प्रगति में", resolved: "हल", closed: "बंद" } },
  suspension: {
    titlePrefix: "खाता",
    titleSuspendedHighlight: "निलंबित",
    titleReviewPrefix: "खाता",
    titleReviewHighlight: "समीक्षाधीन",
    subtitleTemporary: "नीति उल्लंघन के कारण आपका Payvora खाता अस्थायी रूप से प्रतिबंधित किया गया है।",
    subtitlePermanent: "नीति उल्लंघन के कारण आपका Payvora खाता स्थायी रूप से निलंबित कर दिया गया है।",
    subtitleUnderReview: "आपका खाता वर्तमान में हमारी सुरक्षा टीम द्वारा समीक्षाधीन है।",
    detailsHeading: "निलंबन विवरण",
    reviewHeading: "समीक्षा विवरण",
    statusLabel: "स्थिति",
    statusSuspended: "निलंबित",
    statusPermanent: "स्थायी निलंबन",
    statusUnderReview: "समीक्षाधीन",
    reasonLabel: "कारण",
    typeLabel: "निलंबन प्रकार",
    typeTemporary: "अस्थायी",
    typePermanent: "स्थायी",
    typeUnderReview: "समीक्षाधीन",
    durationLabel: "अवधि",
    reviewDateLabel: "समीक्षा तिथि",
    untilPrefix: (d) => `${d} तक`,
    daysRemaining: (d) => `${d} दिन`,
    lessThanDay: "24 घंटे से कम",
    pendingReviewTiming: "समीक्षा लंबित",
    appealEligibilityLabel: "अपील पात्रता",
    appealEligibleValue: "समीक्षा के लिए पात्र",
    appealClosedValue: "अंतिम निर्णय · अपील नहीं",
    reviewStatusLabel: "अनुरोध स्थिति",
    reviewStatusPending: "सुरक्षा जांच लंबित",
    reviewStatusSubmitted: "प्रस्तुत · समीक्षाधीन",
    reviewStatusInProgress: "जांच जारी है",
    reviewStatusReplied: "एडमिन ने उत्तर दिया",
    caseIdLabel: "केस आईडी",
    needHelpTitle: "मदद चाहिए?",
    needHelpTemporary: "यदि यह कार्रवाई गलती से हुई है, तो समीक्षा के लिए अपनी Case ID के साथ सपोर्ट से संपर्क करें।",
    needHelpPermanentAppeal: "यदि यह निर्णय त्रुटिवश हुआ है, तो आप सपोर्ट से समीक्षा का अनुरोध कर सकते हैं।",
    needHelpPermanentClosed: "यह स्थायी निर्णय अंतिम है और इस पर कोई अपील स्वीकार्य नहीं है।",
    needHelpUnderReview: "हमारी टीम आपके मामले की समीक्षा कर रही है। नीचे स्थिति देखें।",
    contactSupportBtn: "सपोर्ट से संपर्क करें",
    viewDetailsBtn: "निलंबन विवरण देखें",
    securityFooter: "Payvora खाता सुरक्षा",
    supportSheetTitle: "सपोर्ट और अपील",
    supportSheetSubtitle: (c) => `केस #${c} के तहत समीक्षा अनुरोध भेजें।`,
    appealDisabledTitle: "अपील बंद है",
    appealDisabledDesc: "यह स्थायी निलंबन अंतिम निर्णय है और नई अपील स्वीकार नहीं करता।",
    appealSubjectDefault: (c) => `समीक्षा अनुरोध - #${c}`,
    subjectLabel: "विषय",
    messageLabel: "आपका संदेश",
    messagePlaceholder: "समीक्षा का कारण स्पष्ट रूप से लिखें...",
    sendAppealBtn: "अनुरोध भेजें",
    sendingAppeal: "भेजा जा रहा है...",
    appealSubmittedTitle: "अनुरोध भेजा गया",
    appealSubmittedDesc: (ref) => `आपका अनुरोध (${ref}) सहायता टीम को प्राप्त हो गया है।`,
    yourRequests: "आपके अनुरोध",
    noRequestsYet: "अभी कोई अनुरोध नहीं भेजा गया है।",
    adminReplyLabel: "एडमिन उत्तर",
    refreshStatusBtn: "स्थिति रीफ़्रेश करें",
    checkingStatus: "जांच हो रही है...",
    statusStillRestricted: "आपका खाता अभी भी प्रतिबंधित है।",
    modalDetailsTitle: "पूर्ण विवरण",
    restrictedOnLabel: "प्रतिबंधित तिथि",
    scheduledLiftLabel: "अनुमानित समाप्ति / समीक्षा",
    moderationNoteLabel: "मॉडरेशन नोट",
    defaultNote: "सुरक्षा और नीति अनुपालन जांच के तहत खाता प्रतिबंधित किया गया।",
    restrictedFeaturesTitle: "प्रभावित सुविधाएं",
    restrictedFeaturesDesc: "मामला हल होने तक टास्क, ऑफ़रवॉल, चेक-इन और निकासी बंद रहेंगे।",
    closeBtn: "बंद करें",
  },
});

const id = makeTranslation({
  common: { back: "Kembali", cancel: "Batal", ok: "OK", retry: "Coba Lagi", refresh: "Segarkan", loading: "Memuat...", copy: "Salin", copied: "Disalin!", earned: "Didapat", completed: "Selesai", pending: "Menunggu", reasonPrefix: "Alasan:" },
  splash: { tagline: "Hasilkan · Mainkan · Tarik", connectingTelegram: "Menghubungkan ke Telegram", verifyingSession: "Memverifikasi sesi", syncingWallet: "Menyinkronkan dompet", ready: "Siap", slowNetwork: "Koneksi lambat, masih memverifikasi...", retryConnection: "Coba lagi", securedViaTelegram: "Diamankan oleh Telegram" },
  gates: { vpnTitle: "Pembatasan Keamanan", vpnBody: "Akses ditolak karena terdeteksi VPN/Proxy. Matikan VPN dan buka kembali.", authFailedTitle: "Autentikasi Gagal", openAppTitle: "Aplikasi Telegram Payvora", openAppBody: "Buka melalui bot resmi Telegram agar terhubung dengan aman.", retryVerification: "Coba Verifikasi Lagi", verifying: "Memverifikasi...", openInBot: (b) => `Buka di @${b}`, authRequired: "Autentikasi Diperlukan", restartFromBot: (e, b) => `${e}. Mulai ulang dari @${b}.`, joinChannelTitle: "Gabung Channel Resmi", joinChannelBody: "Untuk membuka dompet Payvora dan menerima update pembayaran, bergabunglah ke channel resmi kami terlebih dahulu.", joinHandle: (h) => `Gabung @${h}`, step1Desc: "Ketuk Gabung di bawah, subscribe, lalu kembali", verifyMembership: "Verifikasi Keanggotaan", step2Desc: "Pengecekan instan mengaktifkan akun Anda", verifyingMembership: "Memverifikasi...", verifyContinue: "Verifikasi & Lanjutkan", verifiedFooter: "Diverifikasi via Telegram Bot API", notConfirmedErr: (h) => `Keanggotaan di @${h} belum terkonfirmasi. Gabung dulu lalu ketuk Verifikasi.` },
  nav: { home: "Beranda", offers: "Penawaran", tasks: "Tugas", wallet: "Dompet", profile: "Profil", telegramMember: "Anggota Telegram", memberFallback: "Anggota Payvora", openInboxUnread: (c) => `Notifikasi (${c} belum dibaca)`, openInbox: "Notifikasi" },
  alerts: { title: "Notifikasi", unreadLabel: (c) => `${c} belum dibaca`, syncedWithBot: (b) => `Tersinkron dengan @${b}`, inbox: "Kotak Masuk", preferences: "Preferensi", markAllRead: "Tandai dibaca", loading: "Memuat...", emptyTitle: "Belum ada notifikasi", emptyDesc: "Persetujuan tugas, bonus referral, dan status penarikan akan tampil di sini.", unreadTag: "Baru", justNow: "Baru saja", minsAgo: (m) => `${m}m lalu`, hoursAgo: (h) => `${h}j lalu`, catReferral: "Referral", catTask: "Tugas", catOffer: "Penawaran", catSystem: "Sistem", prefsInfo: (b) => `Notifikasi dikirim ke kotak masuk ini dan chat @${b}.`, prefTgTitle: "Notifikasi Chat Bot", prefTgDesc: (b) => `Terima semua info di chat @${b}`, prefRefTitle: "Notifikasi Referral", prefRefDesc: "Saat teman bergabung atau menghasilkan komisi", prefTaskTitle: "Notifikasi Tugas", prefTaskDesc: "Tugas baru & status persetujuan", prefOfferTitle: "Notifikasi Offer & Survei", prefOfferDesc: "Saat hadiah offerwall masuk", openBotChat: (b) => `Buka Chat @${b}` },
  dashboard: { maintenanceDefault: "Sedang pemeliharaan terjadwal. Penarikan dijeda sementara.", availableBalance: "Saldo Tersedia", offers: "Offer", tasks: "Tugas", withdraw: "Tarik", friends: "Teman", dailyCheckIn: "Check-In Harian", coinSingular: "Coin", coinPlural: "Coins", dailySubActive: (p) => `Klaim +${p} Coins setiap 24 jam`, dailySubPaused: "Check-in dijeda sementara", claim: "Klaim", claiming: "Mengklaim...", claimed: "Diklaim", paused: "Dijeda", authReqTitle: "Login Diperlukan", authReqMsg: (b) => `Buka Payvora lewat @${b}.`, dailySuccessTitle: "Hadiah Harian Diklaim!", dailySuccessMsg: (p, u) => `+${p} ${u} ditambahkan ke dompet Anda.`, dailyAlreadyMsg: "Hadiah hari ini sudah diklaim.", sessionExpiredTitle: "Sesi Berakhir", sessionExpiredMsg: (b) => `Buka ulang dari @${b}.`, dailyErrMsg: "Coba lagi nanti.", partnerOfferwalls: "Mitra Offerwall", viewPartners: "Lihat Mitra", surveysBadge: "Survei", paidSurveys: "Survei Berbayar", paidSurveysDesc: "Isi survei & dapatkan hadiah", openSurveyWalls: "Buka Survei", gamesAppsBadge: "Game & Aplikasi", offerPartners: "Mitra Penawaran", offerPartnersDesc: "Tugas game MyLead & mitra", openOfferwalls: "Buka Offerwall", approvedTasks: "Tugas Disetujui", pendingReview: "Menunggu Tinjauan", inviteTitle: "Undang Teman & Hasilkan", inviteBonus: (p) => `Raih ${p}% profit Payvora dalam Coins!`, inviteFallback: "Bagikan tautan undangan Anda", inviteNow: "Undang Sekarang" },
  tasks: { tabs: { All: "Semua", Social: "Sosial", Reviews: "Ulasan", Apps: "Aplikasi", "Sign Up": "Daftar", Other: "Lainnya" }, searchPlaceholder: "Cari tugas...", searchAria: "Cari tugas", clearSearch: "Hapus", heroTitleLine1: "Selesaikan Tugas", heroTitleLine2: "Hasilkan Lebih!", heroSubtitle: "Ikuti channel dan kerjakan tugas mudah.", viewTasks: "Lihat Tugas", taskStats: "Statistik Tugas", myCompleted: "Selesai Saya", availableTasks: "Tersedia", statCompleted: "Selesai", statEarned: "Didapat", statInReview: "Ditinjau", tabAvailable: (n) => `Tersedia (${n})`, tabPending: (n) => `Menunggu (${n})`, tabCompleted: (n) => `Selesai (${n})`, tabDeclined: (n) => `Ditolak (${n})`, declinedAlertTitle: (n) => `${n} tugas ditolak siap dikirim ulang`, declinedAlertSub: "Ketuk untuk memperbaiki dan unggah bukti baru", loading: "Memuat tugas...", noMatch: "Tidak ada tugas cocok.", resetFilters: "Reset Filter", allCaughtUp: "Semua Selesai!", allCaughtUpDesc: "Semua tugas yang tersedia sudah dikirim.", viewPendingBtn: (n) => `Lihat ${n} Menunggu`, resubmitDeclinedBtn: (n) => `Kirim Ulang ${n}`, noActiveTasks: "Belum ada tugas aktif saat ini.", instant: "Instan", declinedResubmit: "Ditolak · Kirim Ulang", tapUploadProof: "Ketuk untuk unggah bukti baru", slotsLeft: (a, t) => `${a}/${t} slot tersisa`, inReviewCount: (n) => `${n} ditinjau`, awaitingReview: (n) => `${n} menunggu verifikasi`, pendingAmount: (c) => `+${c} menunggu`, noPendingTitle: "Tidak Ada Tugas Menunggu", noPendingDesc: "Tugas yang Anda kirim akan muncul di sini.", submittedOn: (d) => `Dikirim ${d}`, pendingReviewBadge: "Menunggu", completedCountLabel: (n) => `${n} selesai`, totalEarnedLabel: (c) => `Total: +${c}`, noCompletedTitle: "Belum Ada Tugas Selesai", noCompletedDesc: "Kerjakan tugas untuk mendapat hadiah.", approvedBadge: "Disetujui", completedOn: (d) => `Selesai ${d}`, declinedBadge: "Ditolak", reviewedOn: (d) => `Ditinjau ${d}`, tapFixResubmit: "Ketuk untuk perbaiki & kirim ulang", maxAttemptsReached: (m) => `Batas maksimal (${m}) tercapai`, noLongerAccepting: "Tidak menerima kiriman lagi" },
  taskDetails: { backToTasks: "Kembali ke Tugas", loadingDetails: "Memuat...", unavailableTitle: "Tidak Tersedia", unavailableDesc: "Tugas tidak ditemukan.", instantVerify: "Verifikasi Instan", slotsLeft: (r, m) => `${r}/${m} Slot`, inReview: (n) => `${n} ditinjau`, minSuffix: (m) => `~${m} mnt`, instructions: "Instruksi", autoStep1: "Ketuk Buka Channel dan bergabung dengan akun ini.", autoStep2: "Kembali dan ketuk Verifikasi & Klaim.", autoStep3: "Hadiah langsung masuk tanpa screenshot.", manualStep1: "Buka tautan dan ikuti ketentuan.", manualStep2: "Ambil screenshot bukti selesai.", manualStep3: "Unggah screenshot di bawah ini.", openChannelGroup: "Buka Channel / Grup", openTaskLink: "Buka Tautan", verifiedCredited: "Terverifikasi & Dikredit!", proofSubmitted: "Bukti Terkirim!", autoCreditedDesc: (c) => `+${c} ditambahkan ke saldo Anda.`, manualSubmittedDesc: "Bukti masuk ke antrean peninjauan.", completedEarned: (c) => `Selesai · +${c}`, pendingReviewTitle: (c) => `Menunggu · +${c}`, submissionDeclined: "Kiriman Ditolak", submittedOnNote: (d, n) => `Dikirim ${d}.${n ? ` Catatan: ${n}` : ""}`, maxAttemptsDesc: (m) => `Batas ${m} percobaan tercapai.`, noSlotsResubmitDesc: "Slot sudah penuh.", browseAvailable: "Lihat Tugas Tersedia", slotsReservedMsg: (p) => `Sisa ${p} slot sedang ditinjau.`, slotsFilledMsg: "Semua slot penuh.", prevDeclined: "Kiriman Sebelumnya Ditolak", attemptOf: (c, m) => `Percobaan ${c} dari ${m}`, fixIssueHint: "Perbaiki dan unggah bukti baru.", verifyingMembership: "Memverifikasi...", verifyAndClaim: (c) => `Verifikasi & Klaim +${c}`, yourTgUsername: "Username Telegram Anda", screenshotProof: "Screenshot Bukti", tapSelectShot: "Pilih gambar", fileFormatHint: "PNG, JPG, WebP maks 5MB", submitting: "Mengirim...", resubmitBtn: "Kirim Ulang", submitBtn: "Kirim Verifikasi", errValidImage: "Gunakan gambar PNG, JPG, atau WebP.", errImageSize: "Maksimal 5MB.", errReopenTg: "Buka ulang dari Telegram.", errInactive: "Tugas tidak aktif.", errCannotResubmit: "Tidak bisa dikirim ulang.", errEnterUsername: "Masukkan username Telegram.", errAttachProof: "Lampirkan screenshot.", errSubmitFailed: "Gagal mengirim.", errVerifyFailed: "Pastikan sudah gabung channel lalu coba lagi.", optimizingProof: "Mengompres gambar...", uploadingProof: "Mengunggah bukti...", verifyingProof: "Memverifikasi & mengirim..." },
  offerwall: { earnMore: "Hasilkan Lebih", chooseOfferwall: "Pilih Offerwall", chooseDesc: "Pilih mitra di bawah untuk mulai menghasilkan.", earnedLabel: (c) => `Didapat: ${c}`, completedLabel: (n) => `${n} selesai`, vpnDetectedTitle: "VPN/Proxy Terdeteksi", vpnDetectedDesc: "Matikan VPN lalu ketuk Coba Lagi.", partnersTitle: "Mitra Offerwall", activityTitle: "Aktivitas Saya", partnersSub: "Selesaikan penawaran dari mitra terpercaya.", activitySub: "Pantau kredit dan status offer.", activityBtn: "Aktivitas", partnersBtn: "Mitra", showingCategory: (c) => `Kategori: ${c}`, showAll: "Semua", reportTitle: "Laporkan Hadiah Hilang", reportDesc: "Sertakan tanggal & level yang diselesaikan (min. 10 karakter).", reportPlaceholder: "Jelaskan langkah yang selesai...", submitting: "Mengirim...", submitReview: "Kirim", reloadTitle: "Muat Ulang", openBrowserTitle: "Buka di Browser", connectingTo: (n) => `Menghubungkan ke ${n}...`, authReqMsg: (b) => `Buka lewat @${b}.`, historyUnavailTitle: "Riwayat Tidak Tersedia", historyUnavailMsg: "Gagal memuat aktivitas.", ticketSubmittedTitle: "Tiket Terkirim", ticketSubmittedMsg: (b) => `Info balasan akan dikirim via @${b}.`, couldNotSubmitTitle: "Gagal", tryAgainMsg: "Silakan coba lagi.", trustedPartner: "Mitra Terpercaya", comingSoon: "Segera", openBtn: "Buka", soonBtn: "Segera", noMatchTitle: "Tidak cocok", noPartnersTitle: "Belum ada mitra", noMatchDesc: "Filter tidak cocok.", noPartnersDesc: "Disembunyikan sementara.", showAllPartners: "Lihat Semua", noActivityTitle: "Belum Ada Aktivitas", noActivityDesc: "Buka mitra mana saja untuk mulai.", partnerCompletions: "Selesai", offerProgress: "Progres", rewardTickets: "Tiket Bantuan", missingRewardBtn: "Hadiah hilang?", replyPrefix: "Balasan:", partnerFallbackDesc: "Selesaikan offer dan hasilkan.", partnerFallbackHighlight: "Terverifikasi", partnerFallbackRegion: "Global", partnerCopy: { mylead: { description: "Instal aplikasi & isi survei.", highlight: "Hadiah Tinggi", region: "Global" }, ayet: { description: "Main game & selesaikan tugas.", highlight: "Terbaik", region: "Dunia" }, lootably: { description: "Aplikasi, game & hadiah.", highlight: "Top", region: "Global" }, torox: { description: "Selesaikan offer & tambah saldo.", highlight: "Premium", region: "Global" }, adgate: { description: "Offer mudah dengan hadiah cepat.", highlight: "Terpercaya", region: "Global" }, cpx: { description: "Survei berbayar kredit instan.", highlight: "Instan", region: "Global" }, tapjoy: { description: "Main game pilihan & dapat Coins.", highlight: "Game", region: "Global" } }, statusLabels: { completed: "Selesai", credited: "Selesai", resolved: "Selesai", pending: "Menunggu", investigating: "Diperiksa", open: "Terbuka", reversed: "Dibatalkan", failed: "Gagal", rejected: "Ditolak", started: "Dimulai" } },
  wallet: { payvoraBalance: "Saldo Payvora", suspended: "Akun Ditangguhkan", verifiedPayout: "Akun Terverifikasi", withdrawFunds: "Tarik Saldo", historyTab: (n) => `Riwayat (${n})`, pausedTitle: "Penarikan Dijeda", maintDefault: "Pemeliharaan terjadwal.", pausedDefault: "Permintaan penarikan dijeda sementara.", selectMethod: "Pilih Metode Penarikan", minBadge: (u) => `Min $${u}`, noMethods: "Tidak ada metode aktif.", stablecoin: "Stablecoin", methodDesc: { usdt: "Pembayaran langsung USDT TRC20", usdt_bep20: "Pembayaran langsung BNB Smart Chain (BEP20)", trx: "Pembayaran langsung ke dompet TRON" }, amountLabel: "Jumlah Penarikan ($)", maxBtn: "MAKS", addressLabels: { usdt: "Alamat USDT (TRC20)", usdt_bep20: "Alamat USDT (BEP20 / BSC)", trx: "Alamat TRON (TRX)" }, processing: "Memproses...", pausedBtn: "Dijeda", requestPayout: "Minta Penarikan", txHistory: "Riwayat Transaksi", loadingHistory: "Memuat...", noTxYet: "Belum ada transaksi.", advRefComm: "Komisi Referral Pengiklan", advRefRev: "Pembalikan Komisi Pengiklan", showMore: (n) => `Lihat Lainnya (${n})`, securityNotice: (u, c) => `Penarikan ditinjau maksimal 24 jam. Minimum $${u} (${c}).`, errAddressEmpty: "Masukkan alamat dompet.", errTrc20: "Alamat TRON TRC20/TRX tidak valid (diawali 'T', 34 karakter).", errBep20: "Alamat BEP20 tidak valid (diawali '0x', 42 karakter).", authReqMsg: (b) => `Buka lewat @${b}.`, selectMethodTitle: "Pilih Metode", selectMethodMsg: "Pilih metode pembayaran.", minAmountTitle: "Minimum", minAmountMsg: (u) => `Minimum penarikan $${u}.`, insuffTitle: "Saldo Kurang", insuffMsg: (u) => `Saldo Anda $${u}.`, invalidAddrTitle: "Alamat Salah", wdSubmittedTitle: "Penarikan Dikirim!", wdSubmittedMsg: (u, m) => `Penarikan $${u} via ${m} sedang ditinjau.`, wdFailedTitle: "Gagal", wdFailedMsg: "Periksa saldo & alamat Anda.", statusLabels: { pending: "Menunggu", processing: "Diproses", completed: "Selesai", approved: "Disetujui", paid: "Dibayar", rejected: "Ditolak", reversed: "Dibatalkan", failed: "Gagal" } },
  referrals: { inviteTitle: "Undang Teman & Hasilkan", inviteDesc: (w) => `Dapatkan ${w}% dari profit Payvora secara instan dalam Coins saat teman yang Anda undang menyelesaikan tugas atau offer.`, invitePausedDesc: "Bonus referral dijeda sementara.", inviteFriendsBtn: "Undang Teman", copyLinkBtn: "Salin Tautan", friendsInvited: "Teman Diundang", offerwallCommission: "Pendapatan Referral", myReferralsTitle: (n) => `Referral Saya (${n})`, loadingReferrals: "Memuat...", noReferralsYet: "Bagikan tautan undangan untuk mulai!", joinedDate: (d) => `Gabung ${d}`, showMore: (n) => `Lihat Lainnya (${n})`, shareMessage: "Gabung Payvora dan hasilkan uang dari tugas dan survei!", earnedFromFriend: "Didapat", accruingRemainder: (c) => `Terkumpul: ${c} Coins (cair otomatis di 0.1 Coins)`, pendingAdvBonus: (c) => `Komisi pengiklan tertunda: +${c}` },
  profile: { memberFallback: "Anggota Payvora", tgIdPrefix: "Telegram ID:", notConnected: "Tidak Terhubung", active: "Aktif", suspended: "Ditangguhkan", channelVerified: "Channel Terverifikasi", verificationPending: "Menunggu Verifikasi", accountId: "ID Akun", walletBalance: "Saldo Dompet", languageTitle: "Bahasa Aplikasi & Bot", languageSubtitle: "Tersinkron otomatis dengan Bot", languageSyncedHint: (b) => `Berlaku di App & @${b}`, languageSavedMsg: (l) => `Bahasa diubah ke ${l}`, inviteTitle: "Undang Teman & Hasilkan", inviteSubActive: (p) => `Bagian ${p}% profit dalam Coins`, inviteSubPaused: "Riwayat referral", wdHistoryTitle: "Riwayat Penarikan", wdHistorySub: "Lihat transaksi & bukti", communityTitle: "Gabung Komunitas Telegram", communitySub: "Info terbaru & bonus", alertsTitle: "Notifikasi Chat Bot", alertsSub: (b) => `Atur notifikasi @${b}`, supportTitle: "Bantuan & Dukungan", supportSub: "Kirim pesan ke admin" },
  support: { title: "Bantuan & Dukungan", subtitle: "Kirim pesan pribadi langsung ke admin Payvora.", confidentialInbox: "Kotak masuk rahasia admin", sentTitle: "Pesan Terkirim", sentDesc: (b) => `Balasan tampil di sini & notifikasi @${b}.`, reference: "Referensi", sendAnother: "Kirim Lagi", backToProfile: "Kembali ke Profil", topic: "Topik", topics: { general: "Umum", tasks: "Tugas", offers: "Penawaran", withdrawal: "Penarikan", account: "Akun", bug: "Bug" }, subject: "Subjek", subjectPlaceholder: "Ringkasan singkat...", message: "Pesan", messagePlaceholder: "Tulis detail kendala Anda...", sending: "Mengirim...", sendBtn: "Kirim ke Admin", myTickets: "Tiket Saya", loadingTickets: "Memuat...", noTickets: "Belum ada tiket.", adminReply: "Balasan Admin", errSubjectMin: "Minimal 3 karakter.", errMessageMin: "Minimal 5 karakter.", errSendFailed: "Gagal mengirim.", unableToSendTitle: "Gagal Mengirim", statusLabels: { open: "Terbuka", in_progress: "Diproses", resolved: "Selesai", closed: "Ditutup" } },
  suspension: {
    titlePrefix: "Akun",
    titleSuspendedHighlight: "Ditangguhkan",
    titleReviewPrefix: "Akun",
    titleReviewHighlight: "Sedang Ditinjau",
    subtitleTemporary: "Akun Payvora Anda dibatasi sementara karena pelanggaran kebijakan.",
    subtitlePermanent: "Akun Payvora Anda ditangguhkan secara permanen karena pelanggaran kebijakan.",
    subtitleUnderReview: "Akun Anda sedang dalam tinjauan keamanan oleh tim moderasi kami.",
    detailsHeading: "Detail Penangguhan",
    reviewHeading: "Detail Tinjauan",
    statusLabel: "Status",
    statusSuspended: "Ditangguhkan",
    statusPermanent: "Penangguhan Permanen",
    statusUnderReview: "Sedang Ditinjau",
    reasonLabel: "Alasan",
    typeLabel: "Tipe Penangguhan",
    typeTemporary: "Sementara",
    typePermanent: "Permanen",
    typeUnderReview: "Dalam Tinjauan",
    durationLabel: "Durasi",
    reviewDateLabel: "Tanggal Tinjauan",
    untilPrefix: (d) => `Hingga ${d}`,
    daysRemaining: (d) => `${d} Hari`,
    lessThanDay: "Kurang dari 24 Jam",
    pendingReviewTiming: "Menunggu Tinjauan",
    appealEligibilityLabel: "Kelayakan Banding",
    appealEligibleValue: "Dapat Ajukan Banding",
    appealClosedValue: "Keputusan Final · Tanpa Banding",
    reviewStatusLabel: "Status Permintaan",
    reviewStatusPending: "Menunggu Pemeriksaan",
    reviewStatusSubmitted: "Terkirim · Dalam Tinjauan",
    reviewStatusInProgress: "Sedang Diinvestigasi",
    reviewStatusReplied: "Dibalas Admin · Cek Info",
    caseIdLabel: "ID Kasus",
    needHelpTitle: "Butuh Bantuan?",
    needHelpTemporary: "Jika tindakan ini dianggap keliru, hubungi dukungan kami dengan menyertakan ID Kasus.",
    needHelpPermanentAppeal: "Jika Anda yakin ini kekeliruan, Anda dapat mengajukan banding lewat dukungan.",
    needHelpPermanentClosed: "Keputusan permanen ini bersifat final dan tidak menerima pengajuan banding.",
    needHelpUnderReview: "Tim moderasi sedang memeriksa kasus Anda. Pantau status di bawah ini.",
    contactSupportBtn: "Hubungi Dukungan",
    viewDetailsBtn: "Lihat Detail Penangguhan",
    securityFooter: "Keamanan Akun Payvora",
    supportSheetTitle: "Hubungi Dukungan",
    supportSheetSubtitle: (c) => `Ajukan peninjauan atau pesan dukungan untuk Kasus #${c}.`,
    appealDisabledTitle: "Banding Ditutup",
    appealDisabledDesc: "Penangguhan permanen ini bersifat final dan tidak dapat diajukan banding.",
    appealSubjectDefault: (c) => `Permintaan Tinjauan - #${c}`,
    subjectLabel: "Subjek",
    messageLabel: "Pesan Anda",
    messagePlaceholder: "Jelaskan alasan permintaan peninjauan akun Anda...",
    sendAppealBtn: "Kirim Permintaan",
    sendingAppeal: "Mengirim...",
    appealSubmittedTitle: "Permintaan Terkirim",
    appealSubmittedDesc: (ref) => `Permintaan Anda (${ref}) telah diteruskan ke Dukungan Payvora.`,
    yourRequests: "Permintaan Anda",
    noRequestsYet: "Belum ada permintaan untuk kasus ini.",
    adminReplyLabel: "Balasan Admin",
    refreshStatusBtn: "Segarkan Status",
    checkingStatus: "Memeriksa...",
    statusStillRestricted: "Akun Anda masih dalam pembatasan.",
    modalDetailsTitle: "Rincian Lengkap",
    restrictedOnLabel: "Tanggal Dibatasi",
    scheduledLiftLabel: "Berakhir / Tinjauan",
    moderationNoteLabel: "Catatan Moderasi",
    defaultNote: "Akses dibatasi berdasarkan tinjauan kepatuhan dan keamanan sistem.",
    restrictedFeaturesTitle: "Fitur Terbatas",
    restrictedFeaturesDesc: "Tugas, penawaran, check-in harian, dan penarikan ditahan hingga kasus selesai.",
    closeBtn: "Tutup",
  },
});

const tr = makeTranslation({
  common: { back: "Geri", cancel: "İptal", ok: "Tamam", retry: "Tekrar Dene", refresh: "Yenile", loading: "Yükleniyor...", copy: "Kopyala", copied: "Kopyalandı!", earned: "Kazanılan", completed: "Tamamlandı", pending: "Beklemede", reasonPrefix: "Sebep:" },
  splash: { tagline: "Kazan · Oyna · Çek", connectingTelegram: "Telegram'a bağlanılıyor", verifyingSession: "Oturum doğrulanıyor", syncingWallet: "Cüzdan eşitleniyor", ready: "Hazır", slowNetwork: "Bağlantı yavaş, doğrulanıyor...", retryConnection: "Tekrar dene", securedViaTelegram: "Telegram ile güvende" },
  gates: { vpnTitle: "Güvenlik Kısıtlaması", vpnBody: "VPN veya Proxy tespit edildi. Lütfen VPN'i kapatıp tekrar açın.", authFailedTitle: "Doğrulama Başarısız", openAppTitle: "Payvora Telegram Uygulaması", openAppBody: "Hesabınızı bağlamak için resmi Telegram botu üzerinden açın.", retryVerification: "Tekrar Dene", verifying: "Doğrulanıyor...", openInBot: (b) => `@${b} ile Aç`, authRequired: "Kimlik Doğrulama Gerekli", restartFromBot: (e, b) => `${e}. @${b} üzerinden yeniden başlatın.`, joinChannelTitle: "Resmi Kanala Katıl", joinChannelBody: "Payvora cüzdanınızı açmak ve ödeme bildirimlerini almak için önce resmi Telegram kanalımıza katılın.", joinHandle: (h) => `@${h} Kanalına Katıl`, step1Desc: "Aşağıdan Katıl'a dokunun, abone olun ve geri dönün", verifyMembership: "Üyeliği Doğrula", step2Desc: "Anlık sunucu kontrolü hesabınızı açar", verifyingMembership: "Doğrulanıyor...", verifyContinue: "Doğrula ve Devam Et", verifiedFooter: "Telegram Bot API ile doğrulandı", notConfirmedErr: (h) => `@${h} üyeliği henüz doğrulanmadı. Kanala katılıp tekrar deneyin.` },
  nav: { home: "Ana Sayfa", offers: "Teklifler", tasks: "Görevler", wallet: "Cüzdan", profile: "Profil", telegramMember: "Telegram Üyesi", memberFallback: "Payvora Üyesi", openInboxUnread: (c) => `Bildirimler (${c} okunmamış)`, openInbox: "Bildirimler" },
  alerts: { title: "Bildirimler", unreadLabel: (c) => `${c} okunmamış`, syncedWithBot: (b) => `@${b} ile eşitlendi`, inbox: "Gelen Kutusu", preferences: "Ayarlar", markAllRead: "Tümünü okundu say", loading: "Yükleniyor...", emptyTitle: "Henüz bildirim yok", emptyDesc: "Görev onayları, referans bonusları ve çekim güncellemeleri burada görünür.", unreadTag: "Okunmamış", justNow: "Şimdi", minsAgo: (m) => `${m}dk önce`, hoursAgo: (h) => `${h}sa önce`, catReferral: "Referans", catTask: "Görev", catOffer: "Teklif", catSystem: "Sistem", prefsInfo: (b) => `Bildirimler buraya ve @${b} sohbetinize gönderilir.`, prefTgTitle: "Bot Sohbet Bildirimleri", prefTgDesc: (b) => `Tüm bildirimleri @${b} içinde al`, prefRefTitle: "Referans Bildirimleri", prefRefDesc: "Arkadaşlar katıldığında veya komisyon kazanıldığında", prefTaskTitle: "Görev Bildirimleri", prefTaskDesc: "Yeni görevler ve onaylar için bildirimler", prefOfferTitle: "Teklif ve Anket Bildirimleri", prefOfferDesc: "Ödüller hesabınıza yattığında", openBotChat: (b) => `@${b} Sohbetini Aç` },
  dashboard: { maintenanceDefault: "Planlı bakım yapılıyor. Çekimler geçici olarak durduruldu.", availableBalance: "Kullanılabilir Bakiye", offers: "Teklifler", tasks: "Görevler", withdraw: "Çekim", friends: "Arkadaşlar", dailyCheckIn: "Günlük Giriş", coinSingular: "Coin", coinPlural: "Coins", dailySubActive: (p) => `24 saatte bir +${p} Coins al`, dailySubPaused: "Günlük giriş geçici olarak duraklatıldı", claim: "Al", claiming: "Alınıyor...", claimed: "Alındı", paused: "Duraklatıldı", authReqTitle: "Giriş Gerekli", authReqMsg: (b) => `Lütfen @${b} üzerinden açın.`, dailySuccessTitle: "Günlük Ödül Alındı!", dailySuccessMsg: (p, u) => `Cüzdanınıza +${p} ${u} eklendi.`, dailyAlreadyMsg: "Bugünkü ödülü zaten aldınız.", sessionExpiredTitle: "Oturum Süresi Doldu", sessionExpiredMsg: (b) => `@${b} üzerinden yeniden açın.`, dailyErrMsg: "Daha sonra tekrar deneyin.", partnerOfferwalls: "Partner Teklif Duvarları", viewPartners: "Tümünü Gör", surveysBadge: "Anketler", paidSurveys: "Ücretli Anketler", paidSurveysDesc: "Anket doldur ve kazan", openSurveyWalls: "Anketleri Aç", gamesAppsBadge: "Oyun & Uygulama", offerPartners: "Teklif Partnerleri", offerPartnersDesc: "MyLead ve oyun görevleri", openOfferwalls: "Teklifleri Aç", approvedTasks: "Onaylı Görevler", pendingReview: "İncelemede", inviteTitle: "Davet Et & Kazan", inviteBonus: (p) => `Payvora kârının %${p}'unu Coins olarak kazan!`, inviteFallback: "Davet bağlantını paylaş ve takip et", inviteNow: "Davet Et" },
  tasks: { tabs: { All: "Tümü", Social: "Sosyal", Reviews: "Yorumlar", Apps: "Uygulamalar", "Sign Up": "Kayıt", Other: "Diğer" }, searchPlaceholder: "Görev ara...", searchAria: "Görev ara", clearSearch: "Temizle", heroTitleLine1: "Görevleri Tamamla", heroTitleLine2: "Daha Çok Kazan!", heroSubtitle: "Kanallara katıl, basit görevlerle kazan.", viewTasks: "Görevleri Gör", taskStats: "Görev İstatistikleri", myCompleted: "Tamamladıklarım", availableTasks: "Mevcut Görevler", statCompleted: "Biten", statEarned: "Kazanılan", statInReview: "İncelemede", tabAvailable: (n) => `Mevcut (${n})`, tabPending: (n) => `Bekleyen (${n})`, tabCompleted: (n) => `Biten (${n})`, tabDeclined: (n) => `Reddedilen (${n})`, declinedAlertTitle: (n) => `${n} reddedilen görev yeniden gönderilebilir`, declinedAlertSub: "Gerekçeyi görüp yeni kanıt yükle", loading: "Yükleniyor...", noMatch: "Eşleşen görev yok.", resetFilters: "Filtreyi Sıfırla", allCaughtUp: "Hepsini Tamamladın!", allCaughtUpDesc: "Mevcut tüm görevleri gönderdin.", viewPendingBtn: (n) => `${n} Bekleyen Gör`, resubmitDeclinedBtn: (n) => `${n} Yeniden Gönder`, noActiveTasks: "Şu an aktif görev yok.", instant: "Anlık", declinedResubmit: "Reddedildi · Yeniden Gönder", tapUploadProof: "Yeni kanıt yükle", slotsLeft: (a, t) => `${a}/${t} yer kaldı`, inReviewCount: (n) => `${n} incelemede`, awaitingReview: (n) => `${n} görev onay bekliyor`, pendingAmount: (c) => `+${c} bekliyor`, noPendingTitle: "Bekleyen Görev Yok", noPendingDesc: "Gönderdiğin görevler burada listelenir.", submittedOn: (d) => `Gönderildi ${d}`, pendingReviewBadge: "İncelemede", completedCountLabel: (n) => `${n} görev tamamlandı`, totalEarnedLabel: (c) => `Toplam: +${c}`, noCompletedTitle: "Henüz Tamamlanan Yok", noCompletedDesc: "Görev tamamlayarak kazanmaya başla.", approvedBadge: "Onaylandı", completedOn: (d) => `Tamamlandı ${d}`, declinedBadge: "Reddedildi", reviewedOn: (d) => `İncelendi ${d}`, tapFixResubmit: "Düzelt ve yeniden gönder", maxAttemptsReached: (m) => `Maksimum deneme (${m}) doldu`, noLongerAccepting: "Artık kabul edilmiyor" },
  taskDetails: { backToTasks: "Görevlere Dön", loadingDetails: "Yükleniyor...", unavailableTitle: "Görev Mevcut Değil", unavailableDesc: "Bu görev artık aktif değil.", instantVerify: "Anlık Doğrulama", slotsLeft: (r, m) => `${r}/${m} Kontenjan`, inReview: (n) => `${n} incelemede`, minSuffix: (m) => `~${m} dk`, instructions: "Talimatlar", autoStep1: "Aşağıdan Kanal / Grubu Aç'a dokunun ve katılın.", autoStep2: "Buraya dönün ve Doğrula & Al'a dokunun.", autoStep3: "Ödül anında cüzdanınıza eklenir.", manualStep1: "Bağlantıyı açın ve adımları izleyin.", manualStep2: "Tamamlandığını gösteren net bir ekran görüntüsü alın.", manualStep3: "Aşağıdan ekran görüntüsünü yükleyin.", openChannelGroup: "Kanalı / Grubu Aç", openTaskLink: "Bağlantıyı Aç", verifiedCredited: "Doğrulandı & Eklendi!", proofSubmitted: "Kanıt Gönderildi!", autoCreditedDesc: (c) => `+${c} bakiyenize eklendi.`, manualSubmittedDesc: "Kanıtınız incelemeye alındı.", completedEarned: (c) => `Tamamlandı · +${c}`, pendingReviewTitle: (c) => `İncelemede · +${c}`, submissionDeclined: "Reddedildi", submittedOnNote: (d, n) => `Tarih: ${d}.${n ? ` Not: ${n}` : ""}`, maxAttemptsDesc: (m) => `${m} deneme sınırına ulaşıldı.`, noSlotsResubmitDesc: "Açık kontenjan kalmadı.", browseAvailable: "Görevlere Göz At", slotsReservedMsg: (p) => `Kalan ${p} kontenjan incelemede.`, slotsFilledMsg: "Tüm kontenjan doldu.", prevDeclined: "Önceki Gönderim Reddedildi", attemptOf: (c, m) => `Deneme ${c} / ${m}`, fixIssueHint: "Sorunu düzeltip yeni ekran görüntüsü yükleyin.", verifyingMembership: "Doğrulanıyor...", verifyAndClaim: (c) => `Doğrula & Al +${c}`, yourTgUsername: "Telegram Kullanıcı Adınız", screenshotProof: "Ekran Görüntüsü", tapSelectShot: "Görsel seçin", fileFormatHint: "PNG, JPG, WebP maks 5MB", submitting: "Gönderiliyor...", resubmitBtn: "Tekrar Gönder", submitBtn: "Doğrulamaya Gönder", errValidImage: "Geçerli bir görsel seçin.", errImageSize: "Maksimum 5MB olmalı.", errReopenTg: "Telegram içinden yeniden açın.", errInactive: "Görev aktif değil.", errCannotResubmit: "Yeniden gönderilemez.", errEnterUsername: "Kullanıcı adınızı yazın.", errAttachProof: "Ekran görüntüsü ekleyin.", errSubmitFailed: "Gönderim başarısız.", errVerifyFailed: "Kanala katıldığınızdan emin olun.", optimizingProof: "Görsel küçültülüyor...", uploadingProof: "Kanıt yükleniyor...", verifyingProof: "Doğrulanıp gönderiliyor..." },
  offerwall: { earnMore: "Daha Çok Kazan", chooseOfferwall: "Teklif Duvarı Seç", chooseDesc: "Kazanmaya başlamak için partner seçin.", earnedLabel: (c) => `Kazanılan: ${c}`, completedLabel: (n) => `${n} tamamlandı`, vpnDetectedTitle: "VPN/Proxy Algılandı", vpnDetectedDesc: "VPN'i kapatın ve Tekrar Dene'ye basın.", partnersTitle: "Partnerler", activityTitle: "Etkinliğim", partnersSub: "Güvenilir partner tekliflerini tamamlayın.", activitySub: "Tamamlananları ve ödülleri takip edin.", activityBtn: "Etkinlik", partnersBtn: "Partnerler", showingCategory: (c) => `Kategori: ${c}`, showAll: "Tümünü Göster", reportTitle: "Eksik Ödül Bildir", reportDesc: "Tarih ve tamamlanan seviyeyi yazın (min 10 karakter).", reportPlaceholder: "Tamamlanan adımı açıklayın...", submitting: "Gönderiliyor...", submitReview: "Gönder", reloadTitle: "Yenile", openBrowserTitle: "Tarayıcıda Aç", connectingTo: (n) => `${n} bağlanıyor...`, authReqMsg: (b) => `@${b} ile açın.`, historyUnavailTitle: "Geçmiş Yok", historyUnavailMsg: "Etkinlik yüklenemedi.", ticketSubmittedTitle: "Talep Alındı", ticketSubmittedMsg: (b) => `@${b} üzerinden bilgilendirileceksiniz.`, couldNotSubmitTitle: "Hata", tryAgainMsg: "Tekrar deneyin.", trustedPartner: "Güvenilir Partner", comingSoon: "Yakında", openBtn: "Aç", soonBtn: "Yakında", noMatchTitle: "Eşleşme Yok", noPartnersTitle: "Partner Yok", noMatchDesc: "Filtreyle eşleşen yok.", noPartnersDesc: "Geçici olarak gizli.", showAllPartners: "Tümünü Göster", noActivityTitle: "Henüz Etkinlik Yok", noActivityDesc: "Başlamak için bir partner açın.", partnerCompletions: "Tamamlananlar", offerProgress: "İlerleme", rewardTickets: "Ödül Talepleri", missingRewardBtn: "Ödül eksik mi?", replyPrefix: "Yanıt:", partnerFallbackDesc: "Teklifleri tamamla ve kazan.", partnerFallbackHighlight: "Doğrulanmış", partnerFallbackRegion: "Küresel", partnerCopy: { mylead: { description: "Uygulama yükle ve anket doldur.", highlight: "Yüksek Ödül", region: "Küresel" }, ayet: { description: "Oyun oyna ve görevleri yap.", highlight: "En İyi", region: "Dünya" }, lootably: { description: "Uygulamalar ve oyun ödülleri.", highlight: "Üst Seviye", region: "Küresel" }, torox: { description: "Kazancını katla.", highlight: "Premium", region: "Küresel" }, adgate: { description: "Basit tekliflerle kazan.", highlight: "Güvenilir", region: "Küresel" }, cpx: { description: "Anında kredili anketler.", highlight: "Anlık", region: "Küresel" }, tapjoy: { description: "Öne çıkan oyunlardan Coin kazan.", highlight: "Oyunlar", region: "Küresel" } }, statusLabels: { completed: "Tamamlandı", credited: "Tamamlandı", resolved: "Çözüldü", pending: "Beklemede", investigating: "İnceleniyor", open: "Açık", reversed: "İptal", failed: "Hata", rejected: "Reddedildi", started: "Başladı" } },
  wallet: { payvoraBalance: "Payvora Bakiyesi", suspended: "Hesap Askıda", verifiedPayout: "Doğrulanmış Hesap", withdrawFunds: "Para Çek", historyTab: (n) => `Geçmiş (${n})`, pausedTitle: "Çekimler Duraklatıldı", maintDefault: "Planlı bakım sürüyor.", pausedDefault: "Çekim talepleri geçici olarak duraklatıldı.", selectMethod: "Ödeme Yöntemi Seç", minBadge: (u) => `Min $${u}`, noMethods: "Aktif yöntem yok.", stablecoin: "Stablecoin", methodDesc: { usdt: "Doğrudan USDT TRC20 cüzdanına", usdt_bep20: "Doğrudan BNB Smart Chain (BEP20)", trx: "Doğrudan TRON (TRX) cüzdanına" }, amountLabel: "Çekim Tutarı ($)", maxBtn: "MAKS", addressLabels: { usdt: "USDT Adresi (TRC20)", usdt_bep20: "USDT Adresi (BEP20 / BSC)", trx: "TRON (TRX) Adresi" }, processing: "İşleniyor...", pausedBtn: "Duraklatıldı", requestPayout: "Çekim Talep Et", txHistory: "İşlem Geçmişi", loadingHistory: "Yükleniyor...", noTxYet: "Henüz işlem yok.", advRefComm: "Reklamveren Referans Komisyonu", advRefRev: "Reklamveren Komisyon İadesi", showMore: (n) => `Daha Fazla (${n})`, securityNotice: (u, c) => `Ödemeler 24 saat içinde incelenir. Min $${u} (${c}).`, errAddressEmpty: "Cüzdan adresinizi girin.", errTrc20: "Geçersiz TRON adresi ('T' ile başlar, 34 karakter).", errBep20: "Geçersiz BEP20 adresi ('0x' ile başlar, 42 karakter).", authReqMsg: (b) => `@${b} üzerinden açın.`, selectMethodTitle: "Yöntem Seç", selectMethodMsg: "Geçerli bir yöntem seçin.", minAmountTitle: "Minimum Tutar", minAmountMsg: (u) => `Minimum $${u}.`, insuffTitle: "Yetersiz Bakiye", insuffMsg: (u) => `Bakiyeniz $${u}.`, invalidAddrTitle: "Geçersiz Adres", wdSubmittedTitle: "Talep Gönderildi!", wdSubmittedMsg: (u, m) => `$${u} (${m}) çekim talebiniz alındı.`, wdFailedTitle: "Başarısız", wdFailedMsg: "Bakiye ve adresi kontrol edin.", statusLabels: { pending: "Beklemede", processing: "İşleniyor", completed: "Tamamlandı", approved: "Onaylandı", paid: "Ödendi", rejected: "Reddedildi", reversed: "İade", failed: "Hata" } },
  referrals: { inviteTitle: "Davet Et ve Kazan", inviteDesc: (w) => `Davet ettiğiniz arkadaşlarınız görev veya teklif tamamladığında Payvora kârının %${w}'unu anında Coins olarak kazanın.`, invitePausedDesc: "Referans bonusları duraklatıldı.", inviteFriendsBtn: "Arkadaş Davet Et", copyLinkBtn: "Bağlantıyı Kopyala", friendsInvited: "Davet Edilen", offerwallCommission: "Referans Kazancı", myReferralsTitle: (n) => `Referanslarım (${n})`, loadingReferrals: "Yükleniyor...", noReferralsYet: "Henüz kimse yok. Linkini paylaş!", joinedDate: (d) => `Katılım ${d}`, showMore: (n) => `Daha Fazla (${n})`, shareMessage: "Payvora'ya katıl ve görev yaparak kazan!", earnedFromFriend: "Kazanılan", accruingRemainder: (c) => `Biriken: ${c} Coins (0.1 Coins olunca eklenir)`, pendingAdvBonus: (c) => `Bekleyen reklam komisyonu: +${c}` },
  profile: { memberFallback: "Payvora Üyesi", tgIdPrefix: "Telegram ID:", notConnected: "Bağlı Değil", active: "Aktif", suspended: "Askıda", channelVerified: "Kanal Doğrulandı", verificationPending: "Beklemede", accountId: "Hesap ID", walletBalance: "Cüzdan Bakiyesi", languageTitle: "Uygulama ve Bot Dili", languageSubtitle: "Telegram Botu ile senkronize", languageSyncedHint: (b) => `Mini App & @${b} için geçerli`, languageSavedMsg: (l) => `Dil ${l} olarak ayarlandı`, inviteTitle: "Davet Et & Kazan", inviteSubActive: (p) => `Kârın %${p}'u Coins olarak`, inviteSubPaused: "Referans geçmişi", wdHistoryTitle: "Çekim Geçmişi", wdHistorySub: "İşlemler ve makbuzlar", communityTitle: "Telegram Topluluğu", communitySub: "Güncellemeler ve bonuslar", alertsTitle: "Bot Bildirimleri", alertsSub: (b) => `@${b} uyarılarını yönet`, supportTitle: "Yardım & Destek", supportSub: "Yöneticilere özel mesaj" },
  support: { title: "Yardım & Destek", subtitle: "Payvora yöneticilerine gizli mesaj gönderin.", confidentialInbox: "Yalnızca yöneticilere özel kutu", sentTitle: "Mesaj Gönderildi", sentDesc: (b) => `Yanıt burada ve @${b} bildirimlerinde görünecektir.`, reference: "Referans", sendAnother: "Yeni Gönder", backToProfile: "Profile Dön", topic: "Konu", topics: { general: "Genel", tasks: "Görevler", offers: "Teklifler", withdrawal: "Çekim", account: "Hesap", bug: "Hata" }, subject: "Başlık", subjectPlaceholder: "Kısa özet...", message: "Mesaj", messagePlaceholder: "Detayları yazın...", sending: "Gönderiliyor...", sendBtn: "Gönder", myTickets: "Destek Taleplerim", loadingTickets: "Yükleniyor...", noTickets: "Henüz talep yok.", adminReply: "Yönetici Yanıtı", errSubjectMin: "En az 3 karakter girin.", errMessageMin: "En az 5 karakter girin.", errSendFailed: "Gönderilemedi.", unableToSendTitle: "Hata", statusLabels: { open: "Açık", in_progress: "İşlemde", resolved: "Çözüldü", closed: "Kapalı" } },
  suspension: {
    titlePrefix: "Hesap",
    titleSuspendedHighlight: "Askıya Alındı",
    titleReviewPrefix: "Hesap",
    titleReviewHighlight: "İncelemede",
    subtitleTemporary: "Payvora hesabınız kural ihlali nedeniyle geçici olarak kısıtlandı.",
    subtitlePermanent: "Payvora hesabınız kural ihlali nedeniyle kalıcı olarak askıya alındı.",
    subtitleUnderReview: "Hesabınız şu anda moderasyon ekibimiz tarafından incelenmektedir.",
    detailsHeading: "Askıya Alma Detayları",
    reviewHeading: "İnceleme Detayları",
    statusLabel: "Durum",
    statusSuspended: "Askıda",
    statusPermanent: "Kalıcı Askı",
    statusUnderReview: "İncelemede",
    reasonLabel: "Neden",
    typeLabel: "Askı Türü",
    typeTemporary: "Geçici",
    typePermanent: "Kalıcı",
    typeUnderReview: "İncelemede",
    durationLabel: "Süre",
    reviewDateLabel: "İnceleme Tarihi",
    untilPrefix: (d) => `${d} tarihine kadar`,
    daysRemaining: (d) => `${d} Gün`,
    lessThanDay: "24 Saatten Az",
    pendingReviewTiming: "İnceleme Bekliyor",
    appealEligibilityLabel: "İtiraz Hakkı",
    appealEligibleValue: "İnceleme Talep Edilebilir",
    appealClosedValue: "Kesin Karar · İtiraz Yok",
    reviewStatusLabel: "Talep Durumu",
    reviewStatusPending: "Güvenlik İncelemesi Bekliyor",
    reviewStatusSubmitted: "Gönderildi · İnceleniyor",
    reviewStatusInProgress: "Araştırılıyor",
    reviewStatusReplied: "Yönetici Yanıtladı",
    caseIdLabel: "Vaka ID",
    needHelpTitle: "Yardım Lazım mı?",
    needHelpTemporary: "Bu işlemin hatalı olduğunu düşünüyorsanız Vaka ID ile desteğe ulaşarak inceleme isteyin.",
    needHelpPermanentAppeal: "Kararın hatalı olduğunu düşünüyorsanız destek üzerinden inceleme talep edebilirsiniz.",
    needHelpPermanentClosed: "Bu kalıcı karar kesindir ve yeni itiraz başvurusu yapılamaz.",
    needHelpUnderReview: "Ekibimiz vakanızı inceliyor. Talep durumunu aşağıdan takip edebilirsiniz.",
    contactSupportBtn: "Destekle İletişime Geç",
    viewDetailsBtn: "Askı Detaylarını Gör",
    securityFooter: "Payvora Hesap Güvenliği",
    supportSheetTitle: "Destek & İtiraz",
    supportSheetSubtitle: (c) => `#${c} numaralı vaka için inceleme talebi gönderin.`,
    appealDisabledTitle: "İtirazlar Kapalı",
    appealDisabledDesc: "Bu kalıcı kısıtlama kesin karar olarak işaretlenmiştir.",
    appealSubjectDefault: (c) => `İnceleme Talebi - #${c}`,
    subjectLabel: "Konu",
    messageLabel: "Mesajınız",
    messagePlaceholder: "Hesabınızın neden yeniden incelenmesi gerektiğini açıklayın...",
    sendAppealBtn: "Talep Gönder",
    sendingAppeal: "Gönderiliyor...",
    appealSubmittedTitle: "Talep Gönderildi",
    appealSubmittedDesc: (ref) => `Talebiniz (${ref}) Payvora Destek ekibine iletildi.`,
    yourRequests: "Talepleriniz",
    noRequestsYet: "Bu vaka için henüz talep gönderilmedi.",
    adminReplyLabel: "Yönetici Yanıtı",
    refreshStatusBtn: "Durumu Yenile",
    checkingStatus: "Kontrol ediliyor...",
    statusStillRestricted: "Hesabınız inceleme sürecinde kısıtlı kalmaya devam ediyor.",
    modalDetailsTitle: "Tam Detaylar",
    restrictedOnLabel: "Kısıtlama Tarihi",
    scheduledLiftLabel: "Bitiş / İnceleme Tarihi",
    moderationNoteLabel: "Moderasyon Notları",
    defaultNote: "Güvenlik ve politika uyumluluk denetimi sonrası erişim kısıtlandı.",
    restrictedFeaturesTitle: "Kısıtlı Özellikler",
    restrictedFeaturesDesc: "Görevler, teklif duvarları, günlük giriş ve çekim işlemleri vaka çözülene kadar kapalıdır.",
    closeBtn: "Kapat",
  },
});

const fr = makeTranslation({
  common: { back: "Retour", cancel: "Annuler", ok: "OK", retry: "Réessayer", refresh: "Actualiser", loading: "Chargement...", copy: "Copier", copied: "Copié !", earned: "Gagné", completed: "Terminé", pending: "En attente", reasonPrefix: "Raison :" },
  splash: { tagline: "Gagnez · Jouez · Retirez", connectingTelegram: "Connexion à Telegram", verifyingSession: "Vérification de session", syncingWallet: "Synchronisation du portefeuille", ready: "Prêt", slowNetwork: "Connexion lente, vérification en cours...", retryConnection: "Réessayer", securedViaTelegram: "Sécurisé via Telegram" },
  gates: { vpnTitle: "Restriction de Sécurité", vpnBody: "Accès refusé en raison d'un VPN ou Proxy. Désactivez-le et rouvrez l'app.", authFailedTitle: "Échec de Connexion", openAppTitle: "App Payvora Telegram", openAppBody: "Ouvrez l'application depuis le bot officiel sur Telegram pour sécuriser votre compte.", retryVerification: "Réessayer", verifying: "Vérification...", openInBot: (b) => `Ouvrir dans @${b}`, authRequired: "Authentification Requise", restartFromBot: (e, b) => `${e}. Redémarrez depuis @${b}.`, joinChannelTitle: "Rejoignez le Canal Officiel", joinChannelBody: "Pour débloquer votre portefeuille Payvora et recevoir nos paiements, rejoignez d'abord notre canal Telegram officiel.", joinHandle: (h) => `Rejoindre @${h}`, step1Desc: "Appuyez sur Rejoindre, abonnez-vous puis revenez", verifyMembership: "Vérifier l'abonnement", step2Desc: "Un contrôle instantané active votre compte", verifyingMembership: "Vérification...", verifyContinue: "Vérifier et Continuer", verifiedFooter: "Vérifié via Telegram Bot API", notConfirmedErr: (h) => `Abonnement à @${h} non confirmé. Rejoignez puis réessayez.` },
  nav: { home: "Accueil", offers: "Offres", tasks: "Tâches", wallet: "Portefeuille", profile: "Profil", telegramMember: "Membre Telegram", memberFallback: "Membre Payvora", openInboxUnread: (c) => `Notifications (${c} non lues)`, openInbox: "Notifications" },
  alerts: { title: "Notifications", unreadLabel: (c) => `${c} non lue(s)`, syncedWithBot: (b) => `Synchronisé avec @${b}`, inbox: "Boîte", preferences: "Préférences", markAllRead: "Tout lire", loading: "Chargement...", emptyTitle: "Aucune notification", emptyDesc: "Les validations, bonus de parrainage et retraits apparaîtront ici.", unreadTag: "Non lu", justNow: "À l'instant", minsAgo: (m) => `il y a ${m}m`, hoursAgo: (h) => `il y a ${h}h`, catReferral: "Parrainage", catTask: "Tâche", catOffer: "Offre", catSystem: "Système", prefsInfo: (b) => `Les alertes arrivent ici et dans votre chat @${b}.`, prefTgTitle: "Alertes du Bot", prefTgDesc: (b) => `Recevez les alertes sur @${b}`, prefRefTitle: "Parrainages", prefRefDesc: "Lorsqu'un ami s'inscrit ou gagne", prefTaskTitle: "Tâches", prefTaskDesc: "Nouvelles tâches et validations", prefOfferTitle: "Offres & Sondages", prefOfferDesc: "Crédits des offerwalls", openBotChat: (b) => `Ouvrir @${b}` },
  dashboard: { maintenanceDefault: "Maintenance en cours. Retraits temporairement en pause.", availableBalance: "Solde Disponible", offers: "Offres", tasks: "Tâches", withdraw: "Retirer", friends: "Amis", dailyCheckIn: "Bonus Quotidien", coinSingular: "Coin", coinPlural: "Coins", dailySubActive: (p) => `Réclamez +${p} Coins toutes les 24h`, dailySubPaused: "Bonus en pause", claim: "Réclamer", claiming: "En cours...", claimed: "Réclamé", paused: "En pause", authReqTitle: "Connexion requise", authReqMsg: (b) => `Ouvrez Payvora via @${b}.`, dailySuccessTitle: "Bonus Réclamé !", dailySuccessMsg: (p, u) => `+${p} ${u} crédités sur votre solde.`, dailyAlreadyMsg: "Déjà réclamé aujourd'hui.", sessionExpiredTitle: "Session Expirée", sessionExpiredMsg: (b) => `Redémarrez via @${b}.`, dailyErrMsg: "Réessayez plus tard.", partnerOfferwalls: "Offerwalls Partenaires", viewPartners: "Voir Tout", surveysBadge: "Sondages", paidSurveys: "Sondages Rémunérés", paidSurveysDesc: "Répondez aux sondages et gagnez", openSurveyWalls: "Ouvrir Sondages", gamesAppsBadge: "Jeux & Apps", offerPartners: "Partenaires d'Offres", offerPartnersDesc: "Jeux et tâches MyLead", openOfferwalls: "Ouvrir Offerwalls", approvedTasks: "Tâches Validées", pendingReview: "En Révision", inviteTitle: "Invitez et Gagnez", inviteBonus: (p) => `Gagnez ${p}% du profit Payvora en Coins !`, inviteFallback: "Partagez votre lien d'invitation", inviteNow: "Inviter" },
  tasks: { tabs: { All: "Tout", Social: "Social", Reviews: "Avis", Apps: "Apps", "Sign Up": "Inscription", Other: "Autre" }, searchPlaceholder: "Rechercher une tâche...", searchAria: "Rechercher", clearSearch: "Effacer", heroTitleLine1: "Accomplissez des Tâches", heroTitleLine2: "Gagnez Plus !", heroSubtitle: "Rejoignez des canaux et gagnez facilement.", viewTasks: "Voir Tâches", taskStats: "Statistiques", myCompleted: "Mes Terminées", availableTasks: "Disponibles", statCompleted: "Validées", statEarned: "Gagné", statInReview: "En Révision", tabAvailable: (n) => `Disponibles (${n})`, tabPending: (n) => `En cours (${n})`, tabCompleted: (n) => `Validées (${n})`, tabDeclined: (n) => `Refusées (${n})`, declinedAlertTitle: (n) => `${n} tâche(s) à renvoyer`, declinedAlertSub: "Touchez pour envoyer une nouvelle preuve", loading: "Chargement...", noMatch: "Aucune tâche correspondante.", resetFilters: "Réinitialiser", allCaughtUp: "Tout est à jour !", allCaughtUpDesc: "Toutes les tâches disponibles ont déjà été soumises.", viewPendingBtn: (n) => `Voir ${n} en cours`, resubmitDeclinedBtn: (n) => `Renvoyer ${n}`, noActiveTasks: "Aucune tâche active pour le moment.", instant: "Instantané", declinedResubmit: "Refusée · Renvoyer", tapUploadProof: "Touchez pour renvoyer une preuve", slotsLeft: (a, t) => `${a}/${t} places`, inReviewCount: (n) => `${n} en révision`, awaitingReview: (n) => `${n} en attente de validation`, pendingAmount: (c) => `+${c} en attente`, noPendingTitle: "Aucune tâche en attente", noPendingDesc: "Vos soumissions apparaîtront ici.", submittedOn: (d) => `Soumise le ${d}`, pendingReviewBadge: "En révision", completedCountLabel: (n) => `${n} terminée(s)`, totalEarnedLabel: (c) => `Total : +${c}`, noCompletedTitle: "Aucune tâche terminée", noCompletedDesc: "Accomplissez des tâches pour gagner.", approvedBadge: "Validée", completedOn: (d) => `Terminée le ${d}`, declinedBadge: "Refusée", reviewedOn: (d) => `Vérifiée le ${d}`, tapFixResubmit: "Corriger et renvoyer", maxAttemptsReached: (m) => `Limite (${m}) atteinte`, noLongerAccepting: "N'accepte plus de soumissions" },
  taskDetails: { backToTasks: "Retour aux tâches", loadingDetails: "Chargement...", unavailableTitle: "Indisponible", unavailableDesc: "Cette tâche n'est plus active.", instantVerify: "Vérification Instantanée", slotsLeft: (r, m) => `${r}/${m} Places`, inReview: (n) => `${n} en révision`, minSuffix: (m) => `~${m} min`, instructions: "Instructions", autoStep1: "Ouvrez le canal ci-dessous et rejoignez avec ce compte.", autoStep2: "Revenez et cliquez sur Vérifier & Réclamer.", autoStep3: "Crédit immédiat sans capture d'écran.", manualStep1: "Ouvrez le lien et suivez les consignes.", manualStep2: "Prenez une capture d'écran claire.", manualStep3: "Envoyez la capture ci-dessous.", openChannelGroup: "Ouvrir Canal / Groupe", openTaskLink: "Ouvrir le Lien", verifiedCredited: "Vérifié et Crédité !", proofSubmitted: "Preuve Envoyée !", autoCreditedDesc: (c) => `+${c} ajoutés à votre solde.`, manualSubmittedDesc: "Votre preuve est en attente de validation.", completedEarned: (c) => `Validée · +${c}`, pendingReviewTitle: (c) => `En Révision · +${c}`, submissionDeclined: "Soumission Refusée", submittedOnNote: (d, n) => `Envoyée le ${d}.${n ? ` Note : ${n}` : ""}`, maxAttemptsDesc: (m) => `Limite de ${m} tentatives atteinte.`, noSlotsResubmitDesc: "Plus aucune place disponible.", browseAvailable: "Voir les tâches", slotsReservedMsg: (p) => `${p} places réservées pour vérification.`, slotsFilledMsg: "Toutes les places sont prises.", prevDeclined: "Soumission précédente refusée", attemptOf: (c, m) => `Tentative ${c} sur ${m}`, fixIssueHint: "Corrigez et renvoyez une capture.", verifyingMembership: "Vérification...", verifyAndClaim: (c) => `Vérifier & Réclamer +${c}`, yourTgUsername: "Votre @utilisateur Telegram", screenshotProof: "Capture d'écran", tapSelectShot: "Choisir une image", fileFormatHint: "PNG, JPG, WebP max 5 Mo", submitting: "Envoi...", resubmitBtn: "Renvoyer", submitBtn: "Envoyer", errValidImage: "Image PNG, JPG ou WebP requise.", errImageSize: "Max 5 Mo.", errReopenTg: "Rouvrez via Telegram.", errInactive: "Tâche inactive.", errCannotResubmit: "Renvoi impossible.", errEnterUsername: "Entrez votre pseudo Telegram.", errAttachProof: "Joignez une capture.", errSubmitFailed: "Échec de l'envoi.", errVerifyFailed: "Vérifiez que vous avez rejoint le canal.", optimizingProof: "Compression de l'image...", uploadingProof: "Envoi de la capture...", verifyingProof: "Vérification et envoi..." },
  offerwall: { earnMore: "Gagnez Plus", chooseOfferwall: "Choisissez un Offerwall", chooseDesc: "Sélectionnez un partenaire pour commencer.", earnedLabel: (c) => `Gagné : ${c}`, completedLabel: (n) => `${n} terminées`, vpnDetectedTitle: "VPN/Proxy Détecté", vpnDetectedDesc: "Désactivez votre VPN et réessayez.", partnersTitle: "Partenaires", activityTitle: "Mon Activité", partnersSub: "Offres vérifiées de nos partenaires.", activitySub: "Suivez vos crédits et postbacks.", activityBtn: "Activité", partnersBtn: "Partenaires", showingCategory: (c) => `Catégorie : ${c}`, showAll: "Tout Voir", reportTitle: "Signaler une Récompense", reportDesc: "Indiquez la date et le niveau atteint (min 10 car.).", reportPlaceholder: "Décrivez l'étape terminée...", submitting: "Envoi...", submitReview: "Envoyer", reloadTitle: "Recharger", openBrowserTitle: "Ouvrir dans le navigateur", connectingTo: (n) => `Connexion à ${n}...`, authReqMsg: (b) => `Ouvrez via @${b}.`, historyUnavailTitle: "Indisponible", historyUnavailMsg: "Impossible de charger l'historique.", ticketSubmittedTitle: "Ticket Envoyé", ticketSubmittedMsg: (b) => `Suivi envoyé via @${b}.`, couldNotSubmitTitle: "Erreur", tryAgainMsg: "Réessayez.", trustedPartner: "Partenaire Fiable", comingSoon: "Bientôt", openBtn: "Ouvrir", soonBtn: "Bientôt", noMatchTitle: "Aucun résultat", noPartnersTitle: "Aucun partenaire", noMatchDesc: "Aucun partenaire trouvé.", noPartnersDesc: "Masqué temporairement.", showAllPartners: "Tout Voir", noActivityTitle: "Aucune Activité", noActivityDesc: "Ouvrez un partenaire pour commencer.", partnerCompletions: "Offres Complétées", offerProgress: "Progression", rewardTickets: "Tickets", missingRewardBtn: "Récompense manquante ?", replyPrefix: "Réponse :", partnerFallbackDesc: "Complétez des offres et gagnez.", partnerFallbackHighlight: "Vérifié", partnerFallbackRegion: "Mondial", partnerCopy: { mylead: { description: "Installez des apps et sondages.", highlight: "Hauts Gains", region: "Mondial" }, ayet: { description: "Jouez et gagnez.", highlight: "Meilleures Offres", region: "Mondial" }, lootably: { description: "Apps, jeux et récompenses.", highlight: "Top", region: "Mondial" }, torox: { description: "Boostez vos revenus.", highlight: "Premium", region: "Mondial" }, adgate: { description: "Offres simples et fiables.", highlight: "Fiable", region: "Mondial" }, cpx: { description: "Sondages rémunérés rapides.", highlight: "Instantané", region: "Mondial" }, tapjoy: { description: "Jouez et gagnez des Coins.", highlight: "Jeux", region: "Mondial" } }, statusLabels: { completed: "Terminé", credited: "Terminé", resolved: "Résolu", pending: "En attente", investigating: "Vérification", open: "Ouvert", reversed: "Annulé", failed: "Échoué", rejected: "Refusé", started: "Démarré" } },
  wallet: { payvoraBalance: "Solde Payvora", suspended: "Compte Suspendu", verifiedPayout: "Compte Vérifié", withdrawFunds: "Retirer", historyTab: (n) => `Historique (${n})`, pausedTitle: "Retraits en Pause", maintDefault: "Maintenance programmée.", pausedDefault: "Retraits temporairement suspendus.", selectMethod: "Méthode de Retrait", minBadge: (u) => `Min $${u}`, noMethods: "Aucune méthode active.", stablecoin: "Stablecoin", methodDesc: { usdt: "Paiement direct USDT TRC20", usdt_bep20: "Paiement direct BNB Smart Chain (BEP20)", trx: "Paiement direct TRON (TRX)" }, amountLabel: "Montant ($)", maxBtn: "MAX", addressLabels: { usdt: "Adresse USDT (TRC20)", usdt_bep20: "Adresse USDT (BEP20 / BSC)", trx: "Adresse TRON (TRX)" }, processing: "Traitement...", pausedBtn: "En pause", requestPayout: "Demander un Retrait", txHistory: "Transactions", loadingHistory: "Chargement...", noTxYet: "Aucune transaction.", advRefComm: "Commission Parrainage Annonceur", advRefRev: "Remboursement Commission Annonceur", showMore: (n) => `Voir Plus (${n})`, securityNotice: (u, c) => `Vérifié sous 24h. Minimum $${u} (${c}).`, errAddressEmpty: "Entrez votre adresse.", errTrc20: "Adresse TRON TRC20/TRX invalide ('T', 34 car.).", errBep20: "Adresse BEP20 invalide ('0x', 42 car.).", authReqMsg: (b) => `Ouvrez via @${b}.`, selectMethodTitle: "Méthode", selectMethodMsg: "Choisissez une méthode.", minAmountTitle: "Minimum", minAmountMsg: (u) => `Minimum $${u}.`, insuffTitle: "Solde Insuffisant", insuffMsg: (u) => `Solde : $${u}.`, invalidAddrTitle: "Adresse Invalide", wdSubmittedTitle: "Retrait Envoyé !", wdSubmittedMsg: (u, m) => `Retrait de $${u} via ${m} soumis.`, wdFailedTitle: "Échec", wdFailedMsg: "Vérifiez votre solde et adresse.", statusLabels: { pending: "En attente", processing: "En cours", completed: "Terminé", approved: "Approuvé", paid: "Payé", rejected: "Refusé", reversed: "Annulé", failed: "Échoué" } },
  referrals: { inviteTitle: "Invitez & Gagnez", inviteDesc: (w) => `Gagnez ${w}% du profit Payvora instantanément en Coins dès que vos amis invités terminent une tâche ou une offre.`, invitePausedDesc: "Bonus en pause.", inviteFriendsBtn: "Inviter", copyLinkBtn: "Copier Lien", friendsInvited: "Amis Invités", offerwallCommission: "Gains de Parrainage", myReferralsTitle: (n) => `Mes Filleuls (${n})`, loadingReferrals: "Chargement...", noReferralsYet: "Partagez votre lien pour commencer !", joinedDate: (d) => `Inscrit ${d}`, showMore: (n) => `Voir Plus (${n})`, shareMessage: "Rejoins Payvora et gagne en accomplissant des offres !", earnedFromFriend: "Gagné", accruingRemainder: (c) => `En cours : ${c} Coins (crédité dès 0.1 Coins)`, pendingAdvBonus: (c) => `Bonus annonceur en attente : +${c}` },
  profile: { memberFallback: "Membre Payvora", tgIdPrefix: "Telegram ID :", notConnected: "Non connecté", active: "Actif", suspended: "Suspendu", channelVerified: "Canal Vérifié", verificationPending: "En attente", accountId: "ID Compte", walletBalance: "Solde", languageTitle: "Langue App & Bot", languageSubtitle: "Synchronisé avec le Bot Telegram", languageSyncedHint: (b) => `Mini App & @${b}`, languageSavedMsg: (l) => `Langue définie sur ${l}`, inviteTitle: "Inviter & Gagner", inviteSubActive: (p) => `${p}% du profit en Coins`, inviteSubPaused: "Historique", wdHistoryTitle: "Historique Retraits", wdHistorySub: "Transactions et reçus", communityTitle: "Communauté Telegram", communitySub: "Actualités et bonus", alertsTitle: "Alertes Bot", alertsSub: (b) => `Gérer les alertes @${b}`, supportTitle: "Aide & Support", supportSub: "Message privé aux admins" },
  support: { title: "Aide & Support", subtitle: "Envoyez un message privé aux admins Payvora.", confidentialInbox: "Boîte confidentielle admins", sentTitle: "Message Envoyé", sentDesc: (b) => `La réponse apparaîtra ici et sur @${b}.`, reference: "Référence", sendAnother: "Nouveau Message", backToProfile: "Retour Profil", topic: "Sujet", topics: { general: "Général", tasks: "Tâches", offers: "Offres", withdrawal: "Retrait", account: "Compte", bug: "Bug" }, subject: "Objet", subjectPlaceholder: "Résumé bref...", message: "Message", messagePlaceholder: "Écrivez votre message...", sending: "Envoi...", sendBtn: "Envoyer", myTickets: "Mes Tickets", loadingTickets: "Chargement...", noTickets: "Aucun ticket.", adminReply: "Réponse Admin", errSubjectMin: "Min 3 caractères.", errMessageMin: "Min 5 caractères.", errSendFailed: "Échec de l'envoi.", unableToSendTitle: "Erreur", statusLabels: { open: "Ouvert", in_progress: "En cours", resolved: "Résolu", closed: "Fermé" } },
  suspension: {
    titlePrefix: "Compte",
    titleSuspendedHighlight: "Suspendu",
    titleReviewPrefix: "Compte",
    titleReviewHighlight: "En Révision",
    subtitleTemporary: "Votre compte Payvora a été temporairement restreint suite à une violation des règles.",
    subtitlePermanent: "Votre compte Payvora a été suspendu de façon permanente suite à une violation.",
    subtitleUnderReview: "Votre compte est actuellement examiné par notre équipe de sécurité.",
    detailsHeading: "Détails de Suspension",
    reviewHeading: "Détails de Révision",
    statusLabel: "Statut",
    statusSuspended: "Suspendu",
    statusPermanent: "Suspension Permanente",
    statusUnderReview: "En Révision",
    reasonLabel: "Motif",
    typeLabel: "Type",
    typeTemporary: "Temporaire",
    typePermanent: "Permanente",
    typeUnderReview: "En Révision",
    durationLabel: "Durée",
    reviewDateLabel: "Date de Révision",
    untilPrefix: (d) => `Jusqu'au ${d}`,
    daysRemaining: (d) => `${d} Jour${d === 1 ? "" : "s"}`,
    lessThanDay: "Moins de 24h",
    pendingReviewTiming: "En attente de révision",
    appealEligibilityLabel: "Éligibilité d'Appel",
    appealEligibleValue: "Révision Possible",
    appealClosedValue: "Décision Finale · Aucun Appel",
    reviewStatusLabel: "Statut de Demande",
    reviewStatusPending: "Vérification en attente",
    reviewStatusSubmitted: "Envoyée · En révision",
    reviewStatusInProgress: "En cours d'analyse",
    reviewStatusReplied: "Réponse Admin disponible",
    caseIdLabel: "ID du Dossier",
    needHelpTitle: "Besoin d'Aide ?",
    needHelpTemporary: "Si vous pensez qu'il s'agit d'une erreur, contactez le support avec votre numéro de dossier.",
    needHelpPermanentAppeal: "Si cette mesure est une erreur, soumettez une demande de révision au support.",
    needHelpPermanentClosed: "Cette décision permanente est définitive et aucun appel n'est accepté.",
    needHelpUnderReview: "Notre équipe examine votre dossier. Suivez l'état de votre demande ci-dessous.",
    contactSupportBtn: "Contacter le Support",
    viewDetailsBtn: "Voir les Détails",
    securityFooter: "Sécurité du Compte Payvora",
    supportSheetTitle: "Contacter le Support",
    supportSheetSubtitle: (c) => `Envoyez une demande de révision pour le dossier #${c}.`,
    appealDisabledTitle: "Appels Fermés",
    appealDisabledDesc: "Cette suspension permanente est définitive et n'accepte plus de recours.",
    appealSubjectDefault: (c) => `Demande de révision - #${c}`,
    subjectLabel: "Objet",
    messageLabel: "Votre Message",
    messagePlaceholder: "Expliquez pourquoi votre compte devrait être réexaminé...",
    sendAppealBtn: "Envoyer la Demande",
    sendingAppeal: "Envoi...",
    appealSubmittedTitle: "Demande Envoyée",
    appealSubmittedDesc: (ref) => `Votre demande (${ref}) a été transmise au support Payvora.`,
    yourRequests: "Vos Demandes",
    noRequestsYet: "Aucune demande soumise pour ce dossier.",
    adminReplyLabel: "Réponse Admin",
    refreshStatusBtn: "Actualiser le Statut",
    checkingStatus: "Vérification...",
    statusStillRestricted: "Votre compte reste restreint pendant l'examen.",
    modalDetailsTitle: "Détails Complets",
    restrictedOnLabel: "Restreint le",
    scheduledLiftLabel: "Fin / Révision Prévue",
    moderationNoteLabel: "Notes de Modération",
    defaultNote: "Accès limité suite à un contrôle de conformité et de sécurité.",
    restrictedFeaturesTitle: "Fonctions Limitées",
    restrictedFeaturesDesc: "Tâches, offres, bonus quotidien et retraits restent bloqués jusqu'à résolution.",
    closeBtn: "Fermer",
  },
});

export const APP_TRANSLATIONS: Record<BotLang, AppTranslations> = {
  en,
  so,
  ar,
  ru,
  es,
  pt,
  hi,
  id,
  tr,
  fr,
};
