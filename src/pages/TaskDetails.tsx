import { useParams, useNavigate } from "react-router-dom";
import { ArrowLeft, Clock, Users, ShieldAlert, Upload, CheckCircle, X, ExternalLink, Zap, RefreshCw, Smartphone, Monitor, Plus } from "lucide-react";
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
const MAX_PROOF_IMAGES = 3;
const MAX_PROOF_COMMENT_LEN = 500;

interface ProofAttachment {
  id: string;
  file: File;
  previewUrl: string;
  compressed: CompressedProofResult | null;
  jobPromise: Promise<{ compressed: CompressedProofResult; sha256?: string }>;
}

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
  const [proofImages, setProofImages] = useState<ProofAttachment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [hasActiveCpaClick, setHasActiveCpaClick] = useState(false);
  const [launchingCpa, setLaunchingCpa] = useState(false);
  const [checkingCpaStatus, setCheckingCpaStatus] = useState(false);
  const [cpaNotice, setCpaNotice] = useState<string | null>(null);
  const [proofComment, setProofComment] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const proofImagesRef = useRef<ProofAttachment[]>([]);
  proofImagesRef.current = proofImages;

  useEffect(() => {
    tgBackButton.show(() => navigate("/tasks"));
    return () => tgBackButton.hide();
  }, [navigate]);

  useEffect(() => {
    return () => {
      for (const item of proofImagesRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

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
    const selectedList: File[] = e.target.files ? Array.from(e.target.files) : [];
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (selectedList.length === 0) return;

    const remainingCapacity = MAX_PROOF_IMAGES - proofImages.length;
    if (remainingCapacity <= 0) {
      setError(t.taskDetails.errMaxScreenshots || "You can attach up to 3 screenshots maximum.");
      return;
    }

    const toProcess = selectedList.slice(0, remainingCapacity);
    if (selectedList.length > remainingCapacity) {
      setError(t.taskDetails.errMaxScreenshots || "You can attach up to 3 screenshots maximum.");
    }

    const added: ProofAttachment[] = [];
    for (const selectedFile of toProcess) {
      const ext = selectedFile.name.split(".").pop()?.toLowerCase() || "";
      if (!selectedFile.type.startsWith("image/") || !ALLOWED_IMAGE_EXTS.has(ext)) {
        setError(t.taskDetails.errValidImage);
        continue;
      }
      if (selectedFile.size > 5 * 1024 * 1024) {
        setError(t.taskDetails.errImageSize);
        continue;
      }

      const itemId = `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
      const objUrl = URL.createObjectURL(selectedFile);
      const jobPromise = (async () => {
        const compressed = await compressProofImage(selectedFile);
        const sha256 = await computeFileSha256Hex(compressed.file);
        setProofImages((prev) =>
          prev.map((p) => (p.id === itemId ? { ...p, compressed } : p))
        );
        return { compressed, sha256 };
      })();

      added.push({
        id: itemId,
        file: selectedFile,
        previewUrl: objUrl,
        compressed: null,
        jobPromise,
      });
    }

    if (added.length > 0) {
      setProofImages((prev) => [...prev, ...added].slice(0, MAX_PROOF_IMAGES));
    }
  };

  const removeImage = (targetId: string) => {
    setProofImages((prev) => {
      const target = prev.find((item) => item.id === targetId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== targetId);
    });
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const clearAllImages = () => {
    setProofImages((prev) => {
      for (const item of prev) URL.revokeObjectURL(item.previewUrl);
      return [];
    });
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
    if (proofImages.length === 0) {
      setError(t.taskDetails.errAttachProof);
      return;
    }

    const cleanComment = proofComment.trim().slice(0, MAX_PROOF_COMMENT_LEN);

    setError(null);
    setStatus("submitting");
    setSubmitStage("optimizing");

    const uploadedPaths: string[] = [];
    try {
      const readyItems = await Promise.all(
        proofImages.slice(0, MAX_PROOF_IMAGES).map(async (item) => {
          try {
            const ready = await item.jobPromise;
            const sha256 = ready.sha256 || (await computeFileSha256Hex(ready.compressed.file));
            return { file: ready.compressed.file, sha256 };
          } catch {
            const compressed = await compressProofImage(item.file);
            const sha256 = await computeFileSha256Hex(compressed.file);
            return { file: compressed.file, sha256 };
          }
        })
      );

      setSubmitStage("uploading");
      const uploadResults = await Promise.all(
        readyItems.map(async (ready, idx) => {
          const rawExt = (ready.file.name.split(".").pop() || "webp").toLowerCase();
          const fileExt = ALLOWED_IMAGE_EXTS.has(rawExt) ? rawExt : "webp";
          const objectPath = `${user.uuid}/${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 9)}.${fileExt}`;

          const { error: uploadError } = await supabase.storage
            .from("proofs")
            .upload(objectPath, ready.file, {
              contentType: ready.file.type || undefined,
            });
          if (uploadError) throw uploadError;
          uploadedPaths.push(objectPath);
          return { path: objectPath, sha256: ready.sha256 };
        })
      );

      setSubmitStage("verifying");
      const submitRes = await invokeEdgeFunction<{
        submission_id?: string;
        attempt_count?: number;
      }>("submit_task", {
        task_id: task.id,
        proof_text: uploadResults[0].path,
        proof_paths: uploadResults.map((r) => r.path),
        proof_hash: uploadResults[0].sha256,
        proof_hashes: uploadResults.map((r) => r.sha256),
        proof_comment: cleanComment || undefined,
      });

      uploadedPaths.length = 0;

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

      clearAllImages();
      setProofComment("");
      tgHaptics.notification("success");
      setSubmitStage(null);
      setStatus("success");
    } catch (err: any) {
      if (uploadedPaths.length > 0) {
        try {
          await supabase.storage.from("proofs").remove(uploadedPaths);
        } catch {
          // Best-effort cleanup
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
          className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-medium text-[#5B6B84] hover:text-[#0B1528] cursor-pointer"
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
          className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-medium text-[#5B6B84] hover:text-[#0B1528] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
          <span>{t.taskDetails.backToTasks}</span>
        </button>
        <div className="surface-card p-6 text-center space-y-2">
          <ShieldAlert className="w-6 h-6 text-[#D97706] mx-auto" />
          <h3 className="text-sm font-semibold text-[#0B1528]">{t.taskDetails.unavailableTitle}</h3>
          <p className="text-xs text-[#5B6B84]">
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
        className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-medium text-[#5B6B84] hover:text-[#0B1528] cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
        <span>{t.taskDetails.backToTasks}</span>
      </button>

      {/* Task Overview Card */}
      <div className="surface-card p-5 space-y-3.5">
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
              <div className="flex items-center gap-1.5 flex-wrap text-xs text-[#5B6B84]">
                <span className={`font-medium ${getTaskPlatformAccentClass(taskPlatform)}`}>
                  {t.tasks.tabs[(task.category || "Other") as keyof typeof t.tasks.tabs] || task.category || t.tasks.tabs.Other}
                </span>
                {isAutoTelegramJoin && (
                  <>
                    <span className="text-[#8A99B0]" aria-hidden="true">·</span>
                    <span className="text-[#059669] font-medium inline-flex items-center gap-0.5">
                      <Zap className="w-3 h-3" />
                      {t.taskDetails.instantVerify}
                    </span>
                  </>
                )}
                {isAutoCpaPostback && (
                  <>
                    <span className="text-[#8A99B0]" aria-hidden="true">·</span>
                    <span className="text-[#0D5BFF] font-medium inline-flex items-center gap-0.5">
                      <Zap className="w-3 h-3" />
                      {t.taskDetails.cpaAutoBadge ?? "Auto Track"}
                    </span>
                  </>
                )}
                {deviceBadges.map((dev) => (
                  <span key={dev} className="inline-flex items-center gap-0.5">
                    <span className="text-[#8A99B0] mr-1" aria-hidden="true">·</span>
                    {dev === "desktop" ? (
                      <Monitor className="w-3 h-3" />
                    ) : (
                      <Smartphone className="w-3 h-3" />
                    )}
                    <span>{formatDeviceLabel(dev)}</span>
                  </span>
                ))}
              </div>
              <h1
                className="text-base font-bold text-[#0B1528] mt-1 leading-snug tracking-[-0.015em]"
                style={{ fontFamily: "var(--font-display)" }}
              >
                {task.title}
              </h1>
            </div>
          </div>

          <span className="text-sm font-bold text-[#059669] tabular-nums shrink-0 mt-0.5">
            +{formatCoins(task.reward || 0)}
          </span>
        </div>

        <p className="text-[13px] text-[#5B6B84] leading-relaxed select-text">
          {task.description}
        </p>

        <div className="flex flex-wrap items-center gap-2 text-xs text-[#8A99B0] pt-3 border-t border-[#EEF3FC] tabular-nums">
          <span className="inline-flex items-center gap-1">
            <Users className="w-3.5 h-3.5" />
            <span className={remainingSlots === 0 ? "text-[#D97706] font-medium" : ""}>
              {t.taskDetails.slotsLeft(remainingSlots, maxSlots)}
            </span>
          </span>
          {pendingSlots > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#D97706]">{t.taskDetails.inReview(pendingSlots)}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            <span>{t.taskDetails.minSuffix(task.job_length || 5)}</span>
          </span>
        </div>
      </div>

      {/* Instructions & Action Card */}
      <div className="surface-card p-5 space-y-4">
        <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#8A99B0]">
          {t.taskDetails.instructions}
        </h2>

        {task.proof_instructions ? (
          <p className="text-[13px] text-[#24344D] leading-relaxed whitespace-pre-line select-text">
            {task.proof_instructions}
          </p>
        ) : isAutoTelegramJoin ? (
          <ol className="space-y-2.5 text-[13px] text-[#24344D]">
            {[t.taskDetails.autoStep1, t.taskDetails.autoStep2, t.taskDetails.autoStep3].map((step, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-[#EEF4FF] border border-[#DCE6F7] text-[#0B1528] font-semibold text-[11px] flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                  {idx + 1}
                </span>
                <span className="leading-relaxed">{step}</span>
              </li>
            ))}
          </ol>
        ) : isAutoCpaPostback ? (
          <ol className="space-y-2.5 text-[13px] text-[#24344D]">
            {[
              t.taskDetails.cpaStep1 ?? 'Tap "Start & Track Task" below so Payvora attaches your personal tracking ID.',
              t.taskDetails.cpaStep2 ?? "Complete all required offer steps cleanly in the opened page without VPN.",
              t.taskDetails.cpaStep3 ?? "Your wallet is credited automatically when the partner confirms — no screenshot needed.",
            ].map((step, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-[#EEF4FF] border border-[#DCE6F7] text-[#0B1528] font-semibold text-[11px] flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                  {idx + 1}
                </span>
                <span className="leading-relaxed">{step}</span>
              </li>
            ))}
          </ol>
        ) : (
          <ol className="space-y-2.5 text-[13px] text-[#24344D]">
            {[t.taskDetails.manualStep1, t.taskDetails.manualStep2, t.taskDetails.manualStep3].map((step, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-[#EEF4FF] border border-[#DCE6F7] text-[#0B1528] font-semibold text-[11px] flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                  {idx + 1}
                </span>
                <span className="leading-relaxed">{step}</span>
              </li>
            ))}
          </ol>
        )}

        {safeTargetUrl && !isAutoCpaPostback && (
          <button
            type="button"
            onClick={() => {
              tgHaptics.impact("light");
              openTgLink(safeTargetUrl);
            }}
            className="btn-secondary w-full min-h-[44px] rounded-xl text-xs flex items-center justify-center gap-2 cursor-pointer"
          >
            <PlatformInlineIcon platform={taskPlatform} className="w-4 h-4 shrink-0" />
            <span>{isAutoTelegramJoin ? t.taskDetails.openChannelGroup : t.taskDetails.openTaskLink}</span>
            <ExternalLink className="w-3.5 h-3.5 text-[#5B6B84]" />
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
              <div className="bg-[#059669]/10 border border-[#059669]/25 rounded-xl p-5 text-center space-y-2.5">
                <CheckCircle className="w-7 h-7 mx-auto text-[#059669]" />
                <h4 className="text-sm font-semibold text-[#0B1528]">
                  {isAutoCpaPostback
                    ? t.taskDetails.cpaCreditedTitle ?? t.taskDetails.verifiedCredited
                    : isAutoTelegramJoin
                    ? t.taskDetails.verifiedCredited
                    : t.taskDetails.proofSubmitted}
                </h4>
                <p className="text-xs text-[#5B6B84] leading-relaxed">
                  {isAutoTelegramJoin || isAutoCpaPostback
                    ? t.taskDetails.autoCreditedDesc(formatCoins(task.reward || 0))
                    : t.taskDetails.manualSubmittedDesc}
                </p>
                <button
                  type="button"
                  onClick={() => navigate("/tasks")}
                  className="btn-secondary min-h-[42px] px-4 rounded-xl text-xs cursor-pointer"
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
                className={`rounded-xl p-5 text-center space-y-2 border ${
                  existingSubmission.status === "approved"
                    ? "bg-[#059669]/10 border-[#059669]/25"
                    : existingSubmission.status === "pending"
                    ? "bg-[#D97706]/10 border-[#D97706]/25"
                    : "bg-[#DC2626]/10 border-[#DC2626]/25"
                }`}
              >
                <CheckCircle
                  className={`w-6 h-6 mx-auto ${
                    existingSubmission.status === "approved"
                      ? "text-[#059669]"
                      : existingSubmission.status === "pending"
                      ? "text-[#D97706]"
                      : "text-[#DC2626]"
                  }`}
                />
                <h4 className="text-sm font-semibold text-[#0B1528] capitalize">
                  {existingSubmission.status === "approved"
                    ? t.taskDetails.completedEarned(formatCoins(task.reward || 0))
                    : existingSubmission.status === "pending"
                    ? t.taskDetails.pendingReviewTitle(formatCoins(task.reward || 0))
                    : t.taskDetails.submissionDeclined}
                </h4>
                <p className="text-xs text-[#5B6B84] select-text">
                  {t.taskDetails.submittedOnNote(
                    formatLocaleDate(existingSubmission.submitted_at, lang),
                    existingSubmission.admin_comment
                  )}
                </p>
                {existingSubmission.status === "rejected" && (
                  <p className="text-[11px] text-[#B91C1C]">
                    {maxReached
                      ? t.taskDetails.maxAttemptsDesc(MAX_TASK_RESUBMISSION_ATTEMPTS)
                      : t.taskDetails.noSlotsResubmitDesc}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => navigate("/tasks")}
                  className="btn-secondary min-h-[42px] px-4 rounded-xl text-xs cursor-pointer"
                >
                  {t.taskDetails.backToTasks}
                </button>
              </div>
            );
          }

          if (task.status !== "active" || remainingSlots <= 0) {
            return (
              <div className="bg-[#D97706]/10 border border-[#D97706]/25 rounded-xl p-4 text-center space-y-2.5 text-xs text-[#B45309]">
                <p>
                  {pendingSlots > 0 && remainingSlots <= 0
                    ? t.taskDetails.slotsReservedMsg(pendingSlots)
                    : t.taskDetails.slotsFilledMsg}
                </p>
                <button
                  type="button"
                  onClick={() => navigate("/tasks")}
                  className="btn-secondary min-h-[42px] px-4 rounded-xl text-xs cursor-pointer"
                >
                  {t.taskDetails.browseAvailable}
                </button>
              </div>
            );
          }

          return (
            <>
              {existingSubmission?.status === "rejected" && (
                <div className="rounded-xl p-3.5 bg-[#DC2626]/10 border border-[#DC2626]/25 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#B91C1C]">
                      {t.taskDetails.prevDeclined}
                    </span>
                    <span className="text-[#B91C1C] tabular-nums">
                      {t.taskDetails.attemptOf(existingSubmission.attempt_count || 1, MAX_TASK_RESUBMISSION_ATTEMPTS)}
                    </span>
                  </div>
                  {existingSubmission.admin_comment && (
                    <p className="text-xs text-[#24344D]">
                      {t.common.reasonPrefix} {existingSubmission.admin_comment}
                    </p>
                  )}
                  <p className="text-[11px] text-[#5B6B84]">
                    {t.taskDetails.fixIssueHint}
                  </p>
                </div>
              )}

              {isAutoTelegramJoin ? (
                <div className="space-y-3 pt-3 border-t border-[#EEF3FC]">
                  {error && (
                    <div className="bg-[#DC2626]/10 text-[#B91C1C] px-3 py-2.5 text-xs rounded-xl border border-[#DC2626]/25 flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0 text-[#DC2626]" />
                      <span>{error}</span>
                    </div>
                  )}

                  {!countryEligible && (
                    <div className="rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/25 px-3 py-2.5 text-xs text-[#B91C1C] flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
                      <span>This task is not available in your country.</span>
                    </div>
                  )}

                  {!deviceEligible && (
                    <div className="rounded-xl bg-[#D97706]/10 border border-[#D97706]/25 px-3 py-2.5 text-xs text-[#B45309] flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
                      <span>
                        This task is only available on <strong>{deviceRequirementText}</strong> devices. Please open Payvora on a compatible device to complete it.
                      </span>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={status === "submitting" || !deviceEligible || !countryEligible}
                    onClick={handleAutoVerify}
                    className="btn-primary w-full min-h-[46px] rounded-xl text-xs disabled:opacity-45 flex items-center justify-center gap-1.5 cursor-pointer"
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
                <div className="space-y-3 pt-3 border-t border-[#EEF3FC]">
                  {error && (
                    <div className="bg-[#DC2626]/10 text-[#B91C1C] px-3 py-2.5 text-xs rounded-xl border border-[#DC2626]/25 flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0 text-[#DC2626]" />
                      <span>{error}</span>
                    </div>
                  )}

                  {hasActiveCpaClick && (
                    <div className="rounded-xl bg-[#EEF4FF] border border-[#E3ECFA] px-3.5 py-3 space-y-1">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0D5BFF]">
                        <Zap className="w-3.5 h-3.5 shrink-0" />
                        <span>{t.taskDetails.cpaTrackingActiveTitle ?? "Tracking Active"}</span>
                      </div>
                      <p className="text-xs text-[#5B6B84] leading-relaxed">
                        {t.taskDetails.cpaTrackingActiveDesc ??
                          "Your personal click ID is active. Once you finish the task, return here or tap Check Status."}
                      </p>
                    </div>
                  )}

                  {!countryEligible && (
                    <div className="rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/25 px-3 py-2.5 text-xs text-[#B91C1C] flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
                      <span>This task is not available in your country.</span>
                    </div>
                  )}

                  {!deviceEligible && (
                    <div className="rounded-xl bg-[#D97706]/10 border border-[#D97706]/25 px-3 py-2.5 text-xs text-[#B45309] flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
                      <span>
                        This task is only available on <strong>{deviceRequirementText}</strong> devices. Please open Payvora on a compatible device to complete it.
                      </span>
                    </div>
                  )}

                  {cpaNotice && (
                    <div className="rounded-xl bg-[#D97706]/10 border border-[#D97706]/25 px-3 py-2.5 text-xs text-[#B45309]">
                      {cpaNotice}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={launchingCpa || !deviceEligible || !countryEligible}
                    onClick={handleLaunchCpaTask}
                    className="btn-primary w-full min-h-[46px] rounded-xl text-xs disabled:opacity-45 flex items-center justify-center gap-1.5 cursor-pointer"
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
                      className="btn-secondary w-full min-h-[44px] rounded-xl text-xs disabled:opacity-45 flex items-center justify-center gap-1.5 cursor-pointer"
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
                <form onSubmit={handleSubmit} className="space-y-3.5 pt-3 border-t border-[#EEF3FC]">
                  {error && (
                    <div className="bg-[#DC2626]/10 text-[#B91C1C] px-3 py-2.5 text-xs rounded-xl border border-[#DC2626]/25 flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0 text-[#DC2626]" />
                      <span>{error}</span>
                    </div>
                  )}

                  {!countryEligible && (
                    <div className="rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/25 px-3 py-2.5 text-xs text-[#B91C1C] flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
                      <span>This task is not available in your country.</span>
                    </div>
                  )}

                  {!deviceEligible && (
                    <div className="rounded-xl bg-[#D97706]/10 border border-[#D97706]/25 px-3 py-2.5 text-xs text-[#B45309] flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
                      <span>
                        This task is only available on <strong>{deviceRequirementText}</strong> devices. Please open Payvora on a compatible device to complete it.
                      </span>
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label htmlFor="proof-comment" className="text-xs font-medium text-[#5B6B84]">
                        {t.taskDetails.proofCommentLabel || "Proof Comment / Report"}
                      </label>
                      <span className="text-[11px] font-medium text-[#8A99B0]">
                        {t.taskDetails.proofCommentOptional || "Optional"} · {proofComment.length}/{MAX_PROOF_COMMENT_LEN}
                      </span>
                    </div>
                    <textarea
                      id="proof-comment"
                      rows={3}
                      maxLength={MAX_PROOF_COMMENT_LEN}
                      disabled={!deviceEligible || !countryEligible || status === "submitting"}
                      value={proofComment}
                      onChange={(e) => setProofComment(e.target.value)}
                      placeholder={
                        t.taskDetails.proofCommentPlaceholder ||
                        "Enter any proof requested above (e.g., username, profile link, email, code, or short note)..."
                      }
                      className="w-full min-h-[84px] px-3.5 py-2.5 rounded-xl border border-[#DCE6F7] bg-[#F5F8FF] text-xs text-[#0B1528] placeholder:text-[#8A99B0] focus:outline-none focus:border-[#0D5BFF] disabled:opacity-50 resize-y leading-relaxed select-text"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="text-xs font-medium text-[#5B6B84]">
                        {t.taskDetails.proofScreenshotsLabel || t.taskDetails.screenshotProof}
                      </label>
                      <span className="text-[11px] font-semibold text-[#8A99B0] tabular-nums">
                        {proofImages.length}/{MAX_PROOF_IMAGES}
                      </span>
                    </div>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      multiple
                      className="hidden"
                      id="screenshot-upload"
                      ref={fileInputRef}
                      disabled={!deviceEligible || !countryEligible || status === "submitting"}
                      onChange={handleFileChange}
                    />

                    {proofImages.length > 0 ? (
                      <div className="space-y-2.5">
                        <div className={`grid gap-2.5 ${proofImages.length === 1 ? "grid-cols-1" : "grid-cols-2"}`}>
                          {proofImages.map((imgItem, idx) => (
                            <div
                              key={imgItem.id}
                              className="relative border border-[#DCE6F7] rounded-xl overflow-hidden bg-[#F5F8FF] aspect-video flex items-center justify-center"
                            >
                              <img
                                src={imgItem.previewUrl}
                                alt={`Proof ${idx + 1}`}
                                className="max-h-full max-w-full object-contain"
                              />
                              <div className="absolute top-2 left-2 rtl:left-auto rtl:right-2 px-2 py-0.5 rounded-md bg-white/95 text-[10.5px] font-semibold text-[#059669] shadow-sm tabular-nums">
                                #{idx + 1} ·{" "}
                                {imgItem.compressed
                                  ? imgItem.compressed.wasCompressed
                                    ? `${formatBytesCompact(imgItem.compressed.originalBytes)} → ${formatBytesCompact(imgItem.compressed.finalBytes)}`
                                    : formatBytesCompact(imgItem.compressed.finalBytes)
                                  : formatBytesCompact(imgItem.file.size)}
                              </div>
                              <button
                                type="button"
                                onClick={() => removeImage(imgItem.id)}
                                disabled={status === "submitting"}
                                aria-label={t.common.cancel}
                                className="absolute top-2 right-2 rtl:right-auto rtl:left-2 min-w-[30px] min-h-[30px] flex items-center justify-center bg-[#0B1528]/70 hover:bg-[#0B1528]/85 text-white rounded-full cursor-pointer disabled:opacity-40 transition-colors"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>

                        {proofImages.length < MAX_PROOF_IMAGES && (
                          <label
                            htmlFor="screenshot-upload"
                            className="border border-dashed border-[#CBDBF5] rounded-xl px-3.5 py-2.5 flex items-center justify-center gap-1.5 text-xs font-semibold text-[#0D5BFF] hover:border-[#0D5BFF]/60 transition cursor-pointer bg-[#F5F8FF]"
                          >
                            <Plus className="w-4 h-4" />
                            <span>
                              {t.taskDetails.addMoreShot || "Add screenshot"} ({proofImages.length}/{MAX_PROOF_IMAGES})
                            </span>
                          </label>
                        )}
                      </div>
                    ) : (
                      <label
                        htmlFor="screenshot-upload"
                        className="border border-dashed border-[#CBDBF5] rounded-xl p-5 flex flex-col items-center justify-center text-[#5B6B84] hover:border-[#BDD2F5] transition cursor-pointer bg-[#F5F8FF]"
                      >
                        <Upload className="w-5 h-5 mb-2 text-[#0B1528]" strokeWidth={1.75} />
                        <span className="text-xs font-semibold text-[#0B1528]">{t.taskDetails.tapSelectShot}</span>
                        <span className="text-[11px] text-[#8A99B0] mt-0.5">{t.taskDetails.fileFormatHint} · 1–{MAX_PROOF_IMAGES}</span>
                      </label>
                    )}
                  </div>

                  {status === "submitting" && (
                    <div className="w-full h-1 rounded-full bg-[#EEF4FF] overflow-hidden">
                      <div
                        className="h-full bg-[#0D5BFF] transition-all duration-300 rounded-full"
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
                    className="btn-primary w-full min-h-[46px] rounded-xl text-xs disabled:opacity-45 flex items-center justify-center gap-1.5 cursor-pointer"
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
