import { useParams, useNavigate } from "react-router-dom";
import { ArrowLeft, Clock, Users, ShieldAlert, Upload, CheckCircle, X, ExternalLink, Zap, RefreshCw, Smartphone, Monitor } from "lucide-react";
import React, { useState, useRef, useEffect, useCallback } from "react";
import { supabase, invokeEdgeFunction } from "../lib/supabase";
import { useTelegram } from "../contexts/TelegramContext";
import { tgHaptics, tgBackButton, openTgLink } from "../lib/telegram";
import {
  PayvoraSpinner,
  PayvoraLoadingState,
  TaskPlatformBadge,
  PlatformInlineIcon,
  getTaskPlatformAccentClass,
  detectTaskPlatform,
} from "../components";
import {
  canResubmitDeclinedTask,
  detectClientDevice,
  formatAllowedDevicesText,
  formatDeviceLabel,
  getTaskDeviceBadges,
  isCountryEligibleForTask,
  isDeviceEligibleForTask,
  MAX_TASK_RESUBMISSION_ATTEMPTS,
} from "../lib/taskLifecycle";
import { formatCoins, formatLocaleDate } from "../lib/utils";
import { useI18n } from "../i18n";
import {
  compressProofImage,
  computeFileSha256Hex,
  formatBytesCompact,
  type CompressedProofResult,
} from "../lib/imageCompression";

interface TaskRecord {
  id: string;
  title: string;
  description: string;
  category?: string;
  reward: number;
  max_completions?: number;
  current_completions?: number;
  pending_submissions?: number;
  remaining_slots?: number;
  target_url?: string | null;
  job_length?: number | null;
  proof_instructions?: string | null;
  verification_type?: "manual_screenshot" | "auto_telegram_join" | "auto_cpa_postback" | string;
  verification_chat_id?: string | null;
  cpa_network?: string | null;
  allowed_countries?: string[] | null;
  allowed_devices?: string[] | null;
  status: string;
}

interface ExistingSubmission {
  id: string;
  status: string;
  submitted_at: string;
  admin_comment?: string | null;
  attempt_count?: number;
}

const ALLOWED_IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp"]);

function isSafeHttpUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function TaskDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, refreshUser, location } = useTelegram();
  const { t, lang } = useI18n();

  const [task, setTask] = useState<TaskRecord | null>(null);
  const [existingSubmission, setExistingSubmission] = useState<ExistingSubmission | null>(null);
  const [loadingTask, setLoadingTask] = useState(true);
  const [status, setStatus] = useState<"idle" | "submitting" | "success">("idle");
  const [submitStage, setSubmitStage] = useState<"optimizing" | "uploading" | "verifying" | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [compressedResult, setCompressedResult] = useState<CompressedProofResult | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hasActiveCpaClick, setHasActiveCpaClick] = useState(false);
  const [launchingCpa, setLaunchingCpa] = useState(false);
  const [checkingCpaStatus, setCheckingCpaStatus] = useState(false);
  const [cpaNotice, setCpaNotice] = useState<string | null>(null);
  const [username, setUsername] = useState(user?.username ? `@${user.username}` : "");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const compressionJobRef = useRef<{
    id: number;
    promise: Promise<{ compressed: CompressedProofResult; sha256?: string }>;
  } | null>(null);
  const filePickCounterRef = useRef(0);

  useEffect(() => {
    tgBackButton.show(() => navigate("/tasks"));
    return () => tgBackButton.hide();
  }, [navigate]);

  useEffect(() => {
    if (user?.username && !username) {
      setUsername(`@${user.username}`);
    }
  }, [user?.username, username]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    let active = true;
    async function loadTaskAndSubmission() {
      if (!id) {
        setLoadingTask(false);
        return;
      }
      setLoadingTask(true);
      try {
        let taskData: TaskRecord | null = null;
        const { data: rpcTask, error: rpcErr } = await supabase
          .rpc("get_task_with_slots", { p_task_id: id })
          .maybeSingle();

        if (!rpcErr && rpcTask) {
          taskData = rpcTask as TaskRecord;
        } else {
          const { data: fallbackData, error: taskErr } = await supabase
            .from("tasks")
            .select("id, title, description, category, reward, max_completions, current_completions, target_url, job_length, proof_instructions, verification_type, verification_chat_id, allowed_countries, allowed_devices, status")
            .eq("id", id)
            .maybeSingle();

          if (!taskErr) {
            taskData = fallbackData as TaskRecord | null;
          } else {
            const { data: legacyData, error: legacyErr } = await supabase
              .from("tasks")
              .select("id, title, description, category, reward, max_completions, current_completions, target_url, job_length, proof_instructions, verification_type, verification_chat_id, status")
              .eq("id", id)
              .maybeSingle();

            if (legacyErr) {
              console.error("Failed to fetch task:", legacyErr);
            } else {
              taskData = legacyData as TaskRecord | null;
            }
          }
        }

        if (!active) return;
        setTask(taskData);

        if (user?.uuid && taskData) {
          let subData: any = null;
          const { data: fullSub, error: fullSubErr } = await supabase
            .from("submissions")
            .select("id, status, submitted_at, admin_comment, attempt_count")
            .eq("task_id", id)
            .eq("user_id", user.uuid)
            .maybeSingle();

          if (!fullSubErr) {
            subData = fullSub;
          } else {
            const { data: legacySub } = await supabase
              .from("submissions")
              .select("id, status, submitted_at, admin_comment")
              .eq("task_id", id)
              .eq("user_id", user.uuid)
              .maybeSingle();
            subData = legacySub;
          }

          if (active && subData) {
            setExistingSubmission(subData as ExistingSubmission);
          }

          if (
            active &&
            taskData.verification_type === "auto_cpa_postback" &&
            subData?.status !== "approved"
          ) {
            const cutoffIso = new Date(Date.now() - 14 * 24 * 3600 * 1000).toISOString();
            const { data: clickRow } = await supabase
              .from("task_cpa_clicks")
              .select("opaque_click_id, status, created_at")
              .eq("task_id", id)
              .eq("user_id", user.uuid)
              .eq("status", "clicked")
              .gte("created_at", cutoffIso)
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle();

            if (active && clickRow?.opaque_click_id) {
              setHasActiveCpaClick(true);
            }
          }
        }
      } catch (err) {
        console.error("Task load error:", err);
      } finally {
        if (active) setLoadingTask(false);
      }
    }

    loadTaskAndSubmission();
    return () => {
      active = false;
    };
  }, [id, user?.uuid]);

  const refreshCpaCompletion = useCallback(
    async (manual = false) => {
      if (!id || !user?.uuid) return;
      if (manual) {
        setCheckingCpaStatus(true);
        setError(null);
        setCpaNotice(null);
      }
      try {
        const { data: subData } = await supabase
          .from("submissions")
          .select("id, status, submitted_at, admin_comment, attempt_count")
          .eq("task_id", id)
          .eq("user_id", user.uuid)
          .maybeSingle();

        if (subData?.status === "approved") {
          setExistingSubmission(subData as ExistingSubmission);
          setHasActiveCpaClick(false);
          await refreshUser().catch(() => {});
          tgHaptics.notification("success");
          setStatus("success");
        } else if (manual) {
          setCpaNotice(
            t.taskDetails.cpaNotConfirmedYet ??
              "Not confirmed by partner yet. Finish all steps cleanly without VPN and check again shortly."
          );
        }
      } catch (err) {
        console.error("CPA completion refresh error:", err);
      } finally {
        if (manual) setCheckingCpaStatus(false);
      }
    },
    [id, user?.uuid, refreshUser, t.taskDetails.cpaNotConfirmedYet]
  );

  useEffect(() => {
    if (
      task?.verification_type !== "auto_cpa_postback" ||
      !hasActiveCpaClick ||
      existingSubmission?.status === "approved" ||
      status === "success"
    ) {
      return;
    }

    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        void refreshCpaCompletion(false);
      }
    };
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    return () => {
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, [task?.verification_type, hasActiveCpaClick, existingSubmission?.status, status, refreshCpaCompletion]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;

    const ext = selectedFile.name.split(".").pop()?.toLowerCase() || "";
    if (!selectedFile.type.startsWith("image/") || !ALLOWED_IMAGE_EXTS.has(ext)) {
      setError(t.taskDetails.errValidImage);
      return;
    }

    if (selectedFile.size > 5 * 1024 * 1024) {
      setError(t.taskDetails.errImageSize);
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(selectedFile);
    setCompressedResult(null);
    setPreviewUrl(URL.createObjectURL(selectedFile));

    // Pre-compress & pre-hash in background while worker confirms username/taps Submit
    const pickId = ++filePickCounterRef.current;
    const jobPromise = (async () => {
      const compressed = await compressProofImage(selectedFile);
      const sha256 = await computeFileSha256Hex(compressed.file);
      if (filePickCounterRef.current === pickId) {
        setCompressedResult(compressed);
      }
      return { compressed, sha256 };
    })();
    compressionJobRef.current = { id: pickId, promise: jobPromise };
  };

  const removeImage = () => {
    filePickCounterRef.current += 1;
    compressionJobRef.current = null;
    setFile(null);
    setCompressedResult(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    tgHaptics.impact("medium");

    if (!user?.uuid) {
      setError(t.taskDetails.errReopenTg);
      return;
    }
    if (!task || task.status !== "active") {
      setError(t.taskDetails.errInactive);
      return;
    }
    if (!countryEligible) {
      setError("This task is not available in your country.");
      return;
    }
    if (!deviceEligible) {
      setError(`This task is only available on ${deviceRequirementText} devices.`);
      return;
    }
    if (
      existingSubmission &&
      !canResubmitDeclinedTask(
        existingSubmission.status,
        task.status,
        remainingSlots,
        existingSubmission.attempt_count
      )
    ) {
      setError(t.taskDetails.errCannotResubmit);
      return;
    }
    const cleanUsername = username.trim();
    if (!cleanUsername) {
      setError(t.taskDetails.errEnterUsername);
      return;
    }
    if (!file) {
      setError(t.taskDetails.errAttachProof);
      return;
    }

    setError(null);
    setStatus("submitting");
    setSubmitStage("optimizing");

    let uploadedObjectPath: string | null = null;
    try {
      let uploadFile = file;
      let proofHash: string | undefined;

      if (compressionJobRef.current) {
        const ready = await compressionJobRef.current.promise;
        uploadFile = ready.compressed.file;
        proofHash = ready.sha256;
      } else {
        const compressed = await compressProofImage(file);
        uploadFile = compressed.file;
        proofHash = await computeFileSha256Hex(uploadFile);
      }

      if (!proofHash) {
        proofHash = await computeFileSha256Hex(uploadFile);
      }

      setSubmitStage("uploading");
      const rawExt = (uploadFile.name.split(".").pop() || "webp").toLowerCase();
      const fileExt = ALLOWED_IMAGE_EXTS.has(rawExt) ? rawExt : "webp";
      // Store inside user's authenticated UUID folder in private bucket (admin views via signed URLs)
      const objectPath = `${user.uuid}/${Date.now()}_${Math.random().toString(36).slice(2, 9)}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from("proofs")
        .upload(objectPath, uploadFile, {
          contentType: uploadFile.type || undefined,
        });

      if (uploadError) throw uploadError;
      uploadedObjectPath = objectPath;

      setSubmitStage("verifying");
      const submitRes = await invokeEdgeFunction<{
        submission_id?: string;
        attempt_count?: number;
      }>("submit_task", {
        task_id: task.id,
        proof_text: objectPath,
        proof_hash: proofHash,
        telegram_username: cleanUsername
      });

      uploadedObjectPath = null; // Persisted by submission; keep file in storage

      setTask((prev) => {
        if (!prev) return prev;
        const nextPending = (prev.pending_submissions || 0) + 1;
        const maxC = prev.max_completions || 100;
        const currC = prev.current_completions || 0;
        return {
          ...prev,
          pending_submissions: nextPending,
          remaining_slots: Math.max(0, maxC - currC - nextPending),
        };
      });

      setExistingSubmission((prev) => ({
        id: submitRes?.submission_id || prev?.id || "submitted",
        status: "pending",
        submitted_at: new Date().toISOString(),
        admin_comment: null,
        attempt_count: submitRes?.attempt_count ?? (prev ? (prev.attempt_count || 1) + 1 : 1),
      }));

      removeImage();
      tgHaptics.notification("success");
      setSubmitStage(null);
      setStatus("success");
    } catch (err: any) {
      if (uploadedObjectPath) {
        try {
          await supabase.storage.from("proofs").remove([uploadedObjectPath]);
        } catch {
          // Best-effort cleanup so rejected/duplicate screenshots do not bloat Storage
        }
      }
      console.error(err);
      tgHaptics.notification("error");
      setError(err.message || t.taskDetails.errSubmitFailed);
      setSubmitStage(null);
      setStatus("idle");
    }
  };

  const handleAutoVerify = async () => {
    tgHaptics.impact("medium");

    if (!user?.uuid) {
      setError(t.taskDetails.errReopenTg);
      return;
    }
    if (!task || task.status !== "active") {
      setError(t.taskDetails.errInactive);
      return;
    }
    if (!countryEligible) {
      setError("This task is not available in your country.");
      return;
    }
    if (!deviceEligible) {
      setError(`This task is only available on ${deviceRequirementText} devices.`);
      return;
    }

    setError(null);
    setStatus("submitting");

    try {
      const autoRes = await invokeEdgeFunction<{
        submission_id?: string;
        attempt_count?: number;
      }>("submit_task", {
        task_id: task.id,
      });

      setTask((prev) => {
        if (!prev) return prev;
        const nextCompleted = (prev.current_completions || 0) + 1;
        const maxC = prev.max_completions || 100;
        const pendingC = prev.pending_submissions || 0;
        return {
          ...prev,
          current_completions: nextCompleted,
          remaining_slots: Math.max(0, maxC - nextCompleted - pendingC),
        };
      });

      setExistingSubmission((prev) => ({
        id: autoRes?.submission_id || prev?.id || "approved",
        status: "approved",
        submitted_at: new Date().toISOString(),
        admin_comment: "Auto-verified via Telegram Bot getChatMember",
        attempt_count: autoRes?.attempt_count ?? (prev ? (prev.attempt_count || 1) + 1 : 1),
      }));

      await refreshUser().catch(() => {});
      tgHaptics.notification("success");
      setStatus("success");
    } catch (err: any) {
      console.error(err);
      tgHaptics.notification("error");
      setError(err.message || t.taskDetails.errVerifyFailed);
      setStatus("idle");
    }
  };

  const handleLaunchCpaTask = async () => {
    tgHaptics.impact("medium");

    if (!user?.uuid) {
      setError(t.taskDetails.errReopenTg);
      return;
    }
    if (!task || task.status !== "active") {
      setError(t.taskDetails.errInactive);
      return;
    }

    if (!countryEligible) {
      setError("This task is not available in your country.");
      return;
    }
    if (!deviceEligible) {
      setError(`This task is only available on ${deviceRequirementText} devices.`);
      return;
    }

    setError(null);
    setCpaNotice(null);
    setLaunchingCpa(true);

    try {
      const launchRes = await invokeEdgeFunction<{
        mode?: string;
        trackingUrl?: string;
        clickId?: string;
      }>("submit_task", {
        action: "launch_cpa_task",
        task_id: task.id,
      });

      if (!launchRes?.trackingUrl) {
        throw new Error(t.taskDetails.errSubmitFailed);
      }

      setHasActiveCpaClick(true);
      openTgLink(launchRes.trackingUrl);
    } catch (err: any) {
      console.error(err);
      tgHaptics.notification("error");
      setError(err?.message || t.taskDetails.errSubmitFailed);
    } finally {
      setLaunchingCpa(false);
    }
  };

  if (loadingTask) {
    return (
      <div className="space-y-4 pb-6">
        <button
          onClick={() => navigate("/tasks")}
          className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-bold text-[#38bdf8] active:opacity-70"
        >
          <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
          <span>{t.taskDetails.backToTasks}</span>
        </button>
        <PayvoraLoadingState message={t.taskDetails.loadingDetails} size="md" className="py-12" />
      </div>
    );
  }

  if (!task) {
    return (
      <div className="space-y-4 pb-6">
        <button
          onClick={() => navigate("/tasks")}
          className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-bold text-[#38bdf8] active:opacity-70"
        >
          <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
          <span>{t.taskDetails.backToTasks}</span>
        </button>
        <div className="card-glass-dark p-6 text-center space-y-2">
          <ShieldAlert className="w-8 h-8 text-amber-400 mx-auto" />
          <h3 className="text-sm font-bold text-white">{t.taskDetails.unavailableTitle}</h3>
          <p className="text-xs text-slate-400">
            {t.taskDetails.unavailableDesc}
          </p>
        </div>
      </div>
    );
  }

  const maxSlots = task.max_completions || 100;
  const approvedSlots = task.current_completions || 0;
  const pendingSlots = task.pending_submissions || 0;
  const remainingSlots =
    typeof task.remaining_slots === "number"
      ? Math.max(0, task.remaining_slots)
      : Math.max(0, maxSlots - approvedSlots - pendingSlots);
  const isAutoTelegramJoin = task.verification_type === "auto_telegram_join";
  const isAutoCpaPostback = task.verification_type === "auto_cpa_postback";
  const countryEligible = isCountryEligibleForTask(task.allowed_countries, location?.countryCode);
  const deviceBadges = getTaskDeviceBadges(task.allowed_devices);
  const deviceEligible = isDeviceEligibleForTask(task.allowed_devices, detectClientDevice());
  const deviceRequirementText = formatAllowedDevicesText(task.allowed_devices);
  const derivedChatUrl =
    !task.target_url && task.verification_chat_id?.startsWith("@")
      ? `https://t.me/${task.verification_chat_id.slice(1)}`
      : null;
  const safeTargetUrl = isSafeHttpUrl(task.target_url || derivedChatUrl);

  const taskPlatform = detectTaskPlatform({
    category: task.category,
    title: task.title,
    description: task.description,
    targetUrl: safeTargetUrl || task.target_url,
    verificationType: task.verification_type,
  });

  return (
    <div className="space-y-4 pb-6">
      <button
        onClick={() => {
          tgHaptics.impact("light");
          navigate("/tasks");
        }}
        className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-bold text-[#38bdf8] active:opacity-70"
      >
        <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
        <span>{t.taskDetails.backToTasks}</span>
      </button>

      {/* Task Info Card */}
      <div className="card-glass-dark p-4 sm:p-5 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <TaskPlatformBadge
              category={task.category}
              title={task.title}
              description={task.description}
              targetUrl={safeTargetUrl || task.target_url}
              verificationType={task.verification_type}
              size="lg"
              className="mt-0.5"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap text-[11px]">
                <span className={`font-bold ${getTaskPlatformAccentClass(taskPlatform)}`}>
                  {t.tasks.tabs[(task.category || "Other") as keyof typeof t.tasks.tabs] || task.category || t.tasks.tabs.Other}
                </span>
                {isAutoTelegramJoin && (
                  <span className="font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-500/25 px-2 py-0.5 rounded-md flex items-center gap-1">
                    <Zap className="w-3 h-3" />
                    <span>{t.taskDetails.instantVerify}</span>
                  </span>
                )}
                {isAutoCpaPostback && (
                  <span className="font-bold text-sky-300 flex items-center gap-1">
                    <Zap className="w-3 h-3" />
                    <span>{t.taskDetails.cpaAutoBadge ?? "Auto Track"}</span>
                  </span>
                )}
                {deviceBadges.map((dev) => (
                  <span
                    key={dev}
                    className="font-semibold text-violet-300 bg-violet-500/15 border border-violet-500/25 px-2 py-0.5 rounded-md flex items-center gap-1"
                  >
                    {dev === "desktop" ? (
                      <Monitor className="w-3 h-3" />
                    ) : (
                      <Smartphone className="w-3 h-3" />
                    )}
                    <span>{formatDeviceLabel(dev)}</span>
                  </span>
                ))}
              </div>
              <h2 className="text-base font-bold text-white mt-1.5 leading-snug">
                {task.title}
              </h2>
            </div>
          </div>
          <div className="text-right rtl:text-left shrink-0">
            <span className="badge-green-pill text-xs font-extrabold px-2.5 py-1 rounded-lg tabular-nums inline-block">
              +{formatCoins(task.reward || 0)}
            </span>
          </div>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed select-text">
          {task.description}
        </p>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400 pt-2 border-t border-white/5">
          <div className="flex items-center gap-1">
            <Users className="w-3.5 h-3.5 text-[#38bdf8]" />
            <span className={remainingSlots === 0 ? "text-amber-400 font-semibold" : ""}>
              {t.taskDetails.slotsLeft(remainingSlots, maxSlots)}
            </span>
          </div>
          {pendingSlots > 0 && (
            <>
              <span>·</span>
              <span className="text-amber-300/90">{t.taskDetails.inReview(pendingSlots)}</span>
            </>
          )}
          <span>·</span>
          <div className="flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-[#38bdf8]" />
            <span>{t.taskDetails.minSuffix(task.job_length || 5)}</span>
          </div>
        </div>
      </div>

      {/* Instructions & Submission */}
      <div className="card-glass-dark p-4 sm:p-5 space-y-4">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
          {t.taskDetails.instructions}
        </h3>

        {task.proof_instructions ? (
          <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-line select-text">
            {task.proof_instructions}
          </p>
        ) : isAutoTelegramJoin ? (
          <ol className="space-y-2 text-xs text-slate-200">
            <li className="flex items-start gap-2">
              <span className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-300 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">1</span>
              <span>{t.taskDetails.autoStep1}</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-300 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">2</span>
              <span>{t.taskDetails.autoStep2}</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-300 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">3</span>
              <span>{t.taskDetails.autoStep3}</span>
            </li>
          </ol>
        ) : isAutoCpaPostback ? (
          <ol className="space-y-2 text-xs text-slate-200">
            <li className="flex items-start gap-2">
              <span className="w-4 h-4 rounded-full bg-sky-500/20 text-[#38bdf8] font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">1</span>
              <span>{t.taskDetails.cpaStep1 ?? 'Tap "Start & Track Task" below so Payvora attaches your personal tracking ID.'}</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="w-4 h-4 rounded-full bg-sky-500/20 text-[#38bdf8] font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">2</span>
              <span>{t.taskDetails.cpaStep2 ?? "Complete all required offer steps cleanly in the opened page without VPN."}</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="w-4 h-4 rounded-full bg-sky-500/20 text-[#38bdf8] font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">3</span>
              <span>{t.taskDetails.cpaStep3 ?? "Your wallet is credited automatically when the partner confirms — no screenshot needed."}</span>
            </li>
          </ol>
        ) : (
          <ol className="space-y-2 text-xs text-slate-200">
            <li className="flex items-start gap-2">
              <span className="w-4 h-4 rounded-full bg-sky-500/20 text-[#38bdf8] font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">1</span>
              <span>{t.taskDetails.manualStep1}</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="w-4 h-4 rounded-full bg-sky-500/20 text-[#38bdf8] font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">2</span>
              <span>{t.taskDetails.manualStep2}</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="w-4 h-4 rounded-full bg-sky-500/20 text-[#38bdf8] font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">3</span>
              <span>{t.taskDetails.manualStep3}</span>
            </li>
          </ol>
        )}

        {safeTargetUrl && !isAutoCpaPostback && (
          <button
            type="button"
            onClick={() => {
              tgHaptics.impact("light");
              openTgLink(safeTargetUrl);
            }}
            className={`w-full py-2.5 rounded-xl font-bold text-xs text-center border transition active:scale-98 shadow-sm flex items-center justify-center gap-1.5 ${
              taskPlatform === "youtube"
                ? "bg-[#FF0000]/15 hover:bg-[#FF0000]/25 text-red-200 border-[#FF0000]/35"
                : taskPlatform === "reddit"
                ? "bg-[#FF4500]/15 hover:bg-[#FF4500]/25 text-orange-200 border-[#FF4500]/35"
                : taskPlatform === "instagram"
                ? "bg-pink-500/15 hover:bg-pink-500/25 text-pink-200 border-pink-500/35"
                : taskPlatform === "facebook" || taskPlatform === "linkedin"
                ? "bg-[#1877F2]/15 hover:bg-[#1877F2]/25 text-blue-200 border-[#1877F2]/35"
                : "bg-sky-500/15 hover:bg-sky-500/25 text-[#38bdf8] border-sky-500/30"
            }`}
          >
            <PlatformInlineIcon platform={taskPlatform} className="w-4 h-4 shrink-0" />
            <span>{isAutoTelegramJoin ? t.taskDetails.openChannelGroup : t.taskDetails.openTaskLink}</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        )}

        {(() => {
          const allowResubmit = existingSubmission
            ? canResubmitDeclinedTask(
                existingSubmission.status,
                task.status,
                remainingSlots,
                existingSubmission.attempt_count
              )
            : false;

          if (status === "success") {
            return (
              <div className="bg-emerald-500/15 border border-emerald-500/30 rounded-2xl p-4 text-center space-y-2.5">
                <CheckCircle className="w-8 h-8 mx-auto text-emerald-400" />
                <h4 className="text-sm font-bold text-white">
                  {isAutoCpaPostback
                    ? t.taskDetails.cpaCreditedTitle ?? t.taskDetails.verifiedCredited
                    : isAutoTelegramJoin
                    ? t.taskDetails.verifiedCredited
                    : t.taskDetails.proofSubmitted}
                </h4>
                <p className="text-xs text-slate-300">
                  {isAutoTelegramJoin || isAutoCpaPostback
                    ? t.taskDetails.autoCreditedDesc(formatCoins(task.reward || 0))
                    : t.taskDetails.manualSubmittedDesc}
                </p>
                <button
                  type="button"
                  onClick={() => navigate("/tasks")}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 text-xs font-bold transition active:scale-95"
                >
                  {t.taskDetails.backToTasks}
                </button>
              </div>
            );
          }

          if (existingSubmission && !allowResubmit) {
            const attemptsUsed = existingSubmission.attempt_count || 1;
            const maxReached =
              existingSubmission.status === "rejected" &&
              attemptsUsed >= MAX_TASK_RESUBMISSION_ATTEMPTS;

            return (
              <div
                className={`rounded-2xl p-4 text-center space-y-2 border ${
                  existingSubmission.status === "approved"
                    ? "bg-emerald-500/10 border-emerald-500/30"
                    : existingSubmission.status === "pending"
                    ? "bg-amber-500/10 border-amber-500/30"
                    : "bg-rose-500/10 border-rose-500/30"
                }`}
              >
                <CheckCircle
                  className={`w-7 h-7 mx-auto ${
                    existingSubmission.status === "approved"
                      ? "text-emerald-400"
                      : existingSubmission.status === "pending"
                      ? "text-amber-400"
                      : "text-rose-400"
                  }`}
                />
                <h4 className="text-sm font-bold text-white capitalize">
                  {existingSubmission.status === "approved"
                    ? t.taskDetails.completedEarned(formatCoins(task.reward || 0))
                    : existingSubmission.status === "pending"
                    ? t.taskDetails.pendingReviewTitle(formatCoins(task.reward || 0))
                    : t.taskDetails.submissionDeclined}
                </h4>
                <p className="text-xs text-slate-300 select-text">
                  {t.taskDetails.submittedOnNote(
                    formatLocaleDate(existingSubmission.submitted_at, lang),
                    existingSubmission.admin_comment
                  )}
                </p>
                {existingSubmission.status === "rejected" && (
                  <p className="text-[11px] text-rose-300">
                    {maxReached
                      ? t.taskDetails.maxAttemptsDesc(MAX_TASK_RESUBMISSION_ATTEMPTS)
                      : t.taskDetails.noSlotsResubmitDesc}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => navigate("/tasks")}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold transition active:scale-95"
                >
                  {t.taskDetails.backToTasks}
                </button>
              </div>
            );
          }

          if (task.status !== "active" || remainingSlots <= 0) {
            return (
              <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 text-center space-y-2 text-xs text-amber-200">
                <p>
                  {pendingSlots > 0 && remainingSlots <= 0
                    ? t.taskDetails.slotsReservedMsg(pendingSlots)
                    : t.taskDetails.slotsFilledMsg}
                </p>
                <button
                  type="button"
                  onClick={() => navigate("/tasks")}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold transition active:scale-95"
                >
                  {t.taskDetails.browseAvailable}
                </button>
              </div>
            );
          }

          return (
            <>
              {existingSubmission?.status === "rejected" && (
                <div className="rounded-2xl p-3.5 bg-rose-500/10 border border-rose-500/30 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-rose-300">
                      {t.taskDetails.prevDeclined}
                    </span>
                    <span className="text-[10px] font-bold text-rose-200 bg-rose-500/20 px-2 py-0.5 rounded-full">
                      {t.taskDetails.attemptOf(existingSubmission.attempt_count || 1, MAX_TASK_RESUBMISSION_ATTEMPTS)}
                    </span>
                  </div>
                  {existingSubmission.admin_comment && (
                    <p className="text-xs text-slate-200">
                      {t.common.reasonPrefix} {existingSubmission.admin_comment}
                    </p>
                  )}
                  <p className="text-[11px] text-slate-400">
                    {t.taskDetails.fixIssueHint}
                  </p>
                </div>
              )}

              {isAutoTelegramJoin ? (
                <div className="space-y-3 pt-2 border-t border-white/5">
                  {error && (
                    <div className="bg-rose-500/15 text-rose-300 px-3 py-2 text-xs rounded-xl border border-rose-500/30 flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4 shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}

                  {!countryEligible && (
                    <div className="rounded-xl bg-rose-500/10 border border-rose-400/30 px-3 py-2.5 text-[11px] text-rose-200 flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
                      <span>This task is not available in your country.</span>
                    </div>
                  )}

                  {!deviceEligible && (
                    <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 px-3 py-2.5 text-[11px] text-amber-200 flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
                      <span>
                        This task is only available on <strong>{deviceRequirementText}</strong> devices. Please open Payvora on a compatible device to complete it.
                      </span>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={status === "submitting" || !deviceEligible || !countryEligible}
                    onClick={handleAutoVerify}
                    className="w-full py-3 btn-cyan-glow text-white text-center rounded-xl font-extrabold text-xs transition active:scale-98 disabled:opacity-50 shadow-lg shadow-sky-500/25 flex items-center justify-center gap-1.5"
                  >
                    {status === "submitting" ? (
                      <>
                        <PayvoraSpinner size="sm" />
                        <span>{t.taskDetails.verifyingMembership}</span>
                      </>
                    ) : (
                      <>
                        <Zap className="w-4 h-4" />
                        <span>{t.taskDetails.verifyAndClaim(formatCoins(task.reward || 0))}</span>
                      </>
                    )}
                  </button>
                </div>
              ) : isAutoCpaPostback ? (
                <div className="space-y-3 pt-2 border-t border-white/5">
                  {error && (
                    <div className="bg-rose-500/15 text-rose-300 px-3 py-2 text-xs rounded-xl border border-rose-500/30 flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4 shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}

                  {hasActiveCpaClick && (
                    <div className="rounded-2xl bg-sky-500/10 border border-sky-400/25 px-3.5 py-2.5 space-y-1">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-sky-300">
                        <Zap className="w-3.5 h-3.5 shrink-0" />
                        <span>{t.taskDetails.cpaTrackingActiveTitle ?? "Tracking Active"}</span>
                      </div>
                      <p className="text-[11px] text-slate-300 leading-relaxed">
                        {t.taskDetails.cpaTrackingActiveDesc ??
                          "Your personal click ID is active. Once you finish the task, return here or tap Check Status."}
                      </p>
                    </div>
                  )}

                  {!countryEligible && (
                    <div className="rounded-xl bg-rose-500/10 border border-rose-400/30 px-3 py-2.5 text-[11px] text-rose-200 flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
                      <span>This task is not available in your country.</span>
                    </div>
                  )}

                  {!deviceEligible && (
                    <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 px-3 py-2.5 text-[11px] text-amber-200 flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
                      <span>
                        This task is only available on <strong>{deviceRequirementText}</strong> devices. Please open Payvora on a compatible device to complete it.
                      </span>
                    </div>
                  )}

                  {cpaNotice && (
                    <div className="rounded-xl bg-amber-500/10 border border-amber-400/25 px-3 py-2 text-[11px] text-amber-200">
                      {cpaNotice}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={launchingCpa || !deviceEligible || !countryEligible}
                    onClick={handleLaunchCpaTask}
                    className="w-full min-h-[44px] py-3 btn-cyan-glow text-white text-center rounded-xl font-extrabold text-xs transition active:scale-98 disabled:opacity-50 shadow-lg shadow-sky-500/25 flex items-center justify-center gap-1.5"
                  >
                    {launchingCpa ? (
                      <>
                        <PayvoraSpinner size="sm" />
                        <span>{t.taskDetails.launchingCpa ?? "Generating tracked link..."}</span>
                      </>
                    ) : (
                      <>
                        <ExternalLink className="w-4 h-4" />
                        <span>
                          {t.taskDetails.startTrackCpa
                            ? t.taskDetails.startTrackCpa(formatCoins(task.reward || 0))
                            : `Start & Track Task (+${formatCoins(task.reward || 0)})`}
                        </span>
                      </>
                    )}
                  </button>

                  {hasActiveCpaClick && (
                    <button
                      type="button"
                      disabled={checkingCpaStatus}
                      onClick={() => void refreshCpaCompletion(true)}
                      className="w-full min-h-[44px] py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-sky-300 transition active:scale-95 disabled:opacity-50 flex items-center justify-center gap-1.5"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${checkingCpaStatus ? "animate-spin" : ""}`} />
                      <span>
                        {checkingCpaStatus
                          ? t.taskDetails.checkingCpaStatus ?? "Checking status..."
                          : t.taskDetails.checkCpaStatusBtn ?? "Check Completion Status"}
                      </span>
                    </button>
                  )}
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-3 pt-2 border-t border-white/5">
                  {error && (
                    <div className="bg-rose-500/15 text-rose-300 px-3 py-2 text-xs rounded-xl border border-rose-500/30 flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4 shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}

                  {!countryEligible && (
                    <div className="rounded-xl bg-rose-500/10 border border-rose-400/30 px-3 py-2.5 text-[11px] text-rose-200 flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
                      <span>This task is not available in your country.</span>
                    </div>
                  )}

                  {!deviceEligible && (
                    <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 px-3 py-2.5 text-[11px] text-amber-200 flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
                      <span>
                        This task is only available on <strong>{deviceRequirementText}</strong> devices. Please open Payvora on a compatible device to complete it.
                      </span>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-400 mb-1">
                      {t.taskDetails.yourTgUsername}
                    </label>
                    <input
                      type="text"
                      required
                      disabled={!deviceEligible || !countryEligible}
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="@username"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-white/10 bg-[#0c162e] text-xs text-white focus:outline-none focus:border-sky-400 disabled:opacity-50"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-400 mb-1">
                      {t.taskDetails.screenshotProof}
                    </label>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      id="screenshot-upload"
                      ref={fileInputRef}
                      disabled={!deviceEligible || !countryEligible}
                      onChange={handleFileChange}
                    />

                    {previewUrl ? (
                      <div className="relative border border-white/10 rounded-2xl overflow-hidden bg-[#0c162e] aspect-video flex items-center justify-center">
                        <img src={previewUrl} alt="Preview" className="max-h-full max-w-full object-contain" />
                        <div className="absolute top-2 left-2 rtl:left-auto rtl:right-2 px-2 py-1 rounded-lg bg-black/75 border border-white/10 text-[10px] font-bold text-emerald-300 tabular-nums">
                          {compressedResult
                            ? compressedResult.wasCompressed
                              ? `${formatBytesCompact(compressedResult.originalBytes)} → ${formatBytesCompact(compressedResult.finalBytes)}`
                              : formatBytesCompact(compressedResult.finalBytes)
                            : file
                            ? formatBytesCompact(file.size)
                            : ""}
                        </div>
                        <button
                          type="button"
                          onClick={removeImage}
                          disabled={status === "submitting"}
                          aria-label={t.common.cancel}
                          className="absolute top-2 right-2 rtl:right-auto rtl:left-2 min-w-[40px] min-h-[40px] flex items-center justify-center bg-black/70 text-white rounded-full active:scale-95 disabled:opacity-40"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <label
                        htmlFor="screenshot-upload"
                        className="border border-dashed border-white/15 rounded-2xl p-5 flex flex-col items-center justify-center text-slate-400 hover:border-sky-400 hover:text-sky-300 transition cursor-pointer active:scale-98 bg-[#0c162e]/50"
                      >
                        <Upload className="w-6 h-6 mb-1.5 text-sky-400" />
                        <span className="text-xs font-semibold text-white">{t.taskDetails.tapSelectShot}</span>
                        <span className="text-[10px] text-slate-400 mt-0.5">{t.taskDetails.fileFormatHint}</span>
                      </label>
                    )}
                  </div>

                  {status === "submitting" && (
                    <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-300 rounded-full"
                        style={{
                          width:
                            submitStage === "optimizing"
                              ? "32%"
                              : submitStage === "uploading"
                              ? "70%"
                              : "94%",
                        }}
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={status === "submitting" || !deviceEligible || !countryEligible}
                    className="w-full py-3 btn-cyan-glow text-white text-center rounded-xl font-extrabold text-xs transition active:scale-98 disabled:opacity-50 shadow-lg shadow-sky-500/25 flex items-center justify-center gap-1.5 mt-2"
                  >
                    {status === "submitting" ? (
                      <>
                        <PayvoraSpinner size="sm" />
                        <span>
                          {submitStage === "optimizing"
                            ? t.taskDetails.optimizingProof
                            : submitStage === "uploading"
                            ? t.taskDetails.uploadingProof
                            : submitStage === "verifying"
                            ? t.taskDetails.verifyingProof
                            : t.taskDetails.submitting}
                        </span>
                      </>
                    ) : (
                      <span>
                        {existingSubmission?.status === "rejected"
                          ? t.taskDetails.resubmitBtn
                          : t.taskDetails.submitBtn}
                      </span>
                    )}
                  </button>
                </form>
              )}
            </>
          );
        })()}
      </div>
    </div>
  );
}
