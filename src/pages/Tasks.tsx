import React, { useState, useMemo, useEffect, useCallback } from "react";
import { ChevronRight, CheckCircle2, Clock, Sparkles, XCircle, Zap, Search, X, RotateCcw, Smartphone, Monitor } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import { supabase } from "../lib/supabase";
import { useTelegram } from "../contexts/TelegramContext";
import { tgHaptics } from "../lib/telegram";
import { ASSETS_3D } from "../lib/assets";
import {
  PayvoraLoadingState,
  TaskPlatformBadge,
  detectTaskPlatform,
  getTaskPlatformAccentClass,
} from "../components";
import {
  canResubmitDeclinedTask,
  detectClientDevice,
  filterAvailableTasks,
  formatDeviceLabel,
  getTaskDeviceBadges,
  isCountryEligibleForTask,
  isDeviceEligibleForTask,
  MAX_TASK_RESUBMISSION_ATTEMPTS,
  normalizeAllowedDevices,
  TASK_CATEGORY_TABS,
} from "../lib/taskLifecycle";
import { formatCoins, formatLocaleDate } from "../lib/utils";
import type { TaskItem, UserTaskSubmissionItem } from "../types";
import { useI18n } from "../i18n";

type TaskViewMode = "available" | "pending" | "completed" | "rejected";

export function Tasks() {
  const navigate = useNavigate();
  const { location, user } = useTelegram();
  const { t, lang } = useI18n();
  const [viewMode, setViewMode] = useState<TaskViewMode>("available");
  const [activeTab, setActiveTab] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [jobs, setJobs] = useState<TaskItem[]>([]);
  const [mySubmissions, setMySubmissions] = useState<UserTaskSubmissionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const clientDevice = useMemo(() => detectClientDevice(), []);

  const fetchTasksAndHistory = useCallback(async (isMountedCheck?: () => boolean) => {
    const isActive = () => (isMountedCheck ? isMountedCheck() : true);
    try {
      let rawTasks: any[] | null = null;
      const { data: rpcData, error: rpcErr } = await supabase.rpc('get_active_tasks_with_slots');

      if (!rpcErr && Array.isArray(rpcData)) {
        rawTasks = rpcData;
      } else {
        const { data: fallbackData, error: fallbackErr } = await supabase
          .from('tasks')
          .select('id, title, description, category, reward, max_completions, current_completions, target_url, job_length, allowed_countries, allowed_devices, proof_instructions, verification_type, status, created_at')
          .eq('status', 'active')
          .order('created_at', { ascending: false });

        if (!fallbackErr) {
          rawTasks = fallbackData;
        } else {
          const { data: legacyData } = await supabase
            .from('tasks')
            .select('id, title, description, category, reward, max_completions, current_completions, target_url, job_length, allowed_countries, proof_instructions, verification_type, status, created_at')
            .eq('status', 'active')
            .order('created_at', { ascending: false });
          rawTasks = legacyData;
        }
      }

      if (isActive() && rawTasks) {
        const mapped = rawTasks.filter(task =>
          isCountryEligibleForTask(task.allowed_countries, location?.countryCode) &&
          isDeviceEligibleForTask(task.allowed_devices, clientDevice)
        ).map(task => {
          const total = task.max_completions || 100;
          const approved = task.current_completions || 0;
          const pending = Number(task.pending_submissions || 0);
          const available =
            typeof task.remaining_slots === 'number'
              ? Math.max(0, task.remaining_slots)
              : Math.max(0, total - approved - pending);

          return {
            id: task.id,
            category: task.category || "Other",
            title: task.title,
            description: task.description || undefined,
            targetUrl: task.target_url || null,
            pay: `+${formatCoins(task.reward)}`,
            timeToComplete: task.job_length ? `${task.job_length}m` : "5m",
            available,
            pendingCount: pending,
            total,
            status: task.status,
            verificationType:
              task.verification_type === "auto_telegram_join"
                ? ("auto_telegram_join" as const)
                : task.verification_type === "auto_cpa_postback"
                ? ("auto_cpa_postback" as const)
                : ("manual_screenshot" as const),
            allowedDevices: normalizeAllowedDevices(task.allowed_devices),
          };
        });
        setJobs(mapped);
      }

      if (user?.uuid) {
        const { data: mySubsRpc, error: mySubsErr } = await supabase.rpc('get_my_task_submissions');

        if (!mySubsErr && Array.isArray(mySubsRpc)) {
          if (isActive()) {
            setMySubmissions(
              mySubsRpc.map((row: any) => ({
                submission_id: row.submission_id,
                task_id: row.task_id,
                task_title: row.task_title || "Micro-Task",
                task_category: row.task_category || "Other",
                task_target_url: row.task_target_url || null,
                task_reward: Number(row.task_reward || 0),
                task_status: row.task_status || "active",
                submission_status: row.submission_status,
                earned_amount: Number(row.earned_amount || 0),
                admin_comment: row.admin_comment,
                submitted_at: row.submitted_at,
                reviewed_at: row.reviewed_at,
                attempt_count: Number(row.attempt_count || 1),
              }))
            );
          }
        } else {
          let subsData: any[] | null = null;
          const { data: subsWithAttempts, error: subsErr } = await supabase
            .from('submissions')
            .select('id, task_id, status, admin_comment, submitted_at, reviewed_at, attempt_count, task:tasks(title, category, target_url, reward, status)')
            .eq('user_id', user.uuid)
            .order('submitted_at', { ascending: false });

          if (!subsErr) {
            subsData = subsWithAttempts;
          } else {
            const { data: legacySubs } = await supabase
              .from('submissions')
              .select('id, task_id, status, admin_comment, submitted_at, reviewed_at, task:tasks(title, category, target_url, reward, status)')
              .eq('user_id', user.uuid)
              .order('submitted_at', { ascending: false });
            subsData = legacySubs;
          }

          if (isActive() && subsData) {
            setMySubmissions(
              subsData.map((s: any) => {
                const tObj = Array.isArray(s.task) ? s.task[0] : s.task;
                const rewardVal = Number(tObj?.reward || 0);
                return {
                  submission_id: s.id,
                  task_id: s.task_id,
                  task_title: tObj?.title || "Micro-Task",
                  task_category: tObj?.category || "Other",
                  task_target_url: tObj?.target_url || null,
                  task_reward: rewardVal,
                  task_status: tObj?.status || "active",
                  submission_status: s.status,
                  earned_amount: s.status === "approved" ? rewardVal : 0,
                  admin_comment: s.admin_comment,
                  submitted_at: s.submitted_at,
                  reviewed_at: s.reviewed_at,
                  attempt_count: Number(s.attempt_count || 1),
                };
              })
            );
          }
        }
      }
    } catch (err) {
      console.error("Error fetching tasks:", err);
    } finally {
      if (isActive()) setLoading(false);
    }
  }, [location, user?.uuid]);

  useEffect(() => {
    let active = true;
    const isMounted = () => active;

    fetchTasksAndHistory(isMounted);

    // Keep Available & submission status synced automatically when slots fill up or admin reviews
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        fetchTasksAndHistory(isMounted);
      }
    };
    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    const channel = supabase
      .channel(`tasks-lifecycle-${user?.uuid || "anon"}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks" }, () => {
        fetchTasksAndHistory(isMounted);
      })
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "submissions",
          ...(user?.uuid ? { filter: `user_id=eq.${user.uuid}` } : {}),
        },
        () => {
          fetchTasksAndHistory(isMounted);
        }
      )
      .subscribe();

    return () => {
      active = false;
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      supabase.removeChannel(channel);
    };
  }, [fetchTasksAndHistory, user?.uuid]);

  const submissionByTaskId = useMemo(() => {
    const map = new Map<string, UserTaskSubmissionItem>();
    for (const item of mySubmissions) {
      map.set(item.task_id, item);
    }
    return map;
  }, [mySubmissions]);

  const pendingSubmissions = useMemo(
    () => mySubmissions.filter((s) => s.submission_status === "pending"),
    [mySubmissions]
  );

  const completedSubmissions = useMemo(
    () => mySubmissions.filter((s) => s.submission_status === "approved"),
    [mySubmissions]
  );

  const rejectedSubmissions = useMemo(
    () => mySubmissions.filter((s) => s.submission_status === "rejected"),
    [mySubmissions]
  );

  const taskStats = useMemo(() => {
    const earned = completedSubmissions.reduce((sum, s) => sum + Number(s.earned_amount || s.task_reward || 0), 0);
    const pendingAmount = pendingSubmissions.reduce((sum, s) => sum + Number(s.task_reward || 0), 0);
    return {
      completed: completedSubmissions.length,
      pending: pendingSubmissions.length,
      rejected: rejectedSubmissions.length,
      earned,
      pendingAmount,
    };
  }, [completedSubmissions, pendingSubmissions, rejectedSubmissions]);

  const totalAvailableCount = useMemo(
    () => filterAvailableTasks(jobs, submissionByTaskId, "All", "").length,
    [jobs, submissionByTaskId]
  );

  const jobsById = useMemo(() => {
    const map = new Map<string, TaskItem>();
    for (const job of jobs) map.set(job.id, job);
    return map;
  }, [jobs]);

  const resubmittableRejected = useMemo(
    () =>
      rejectedSubmissions.filter((sub) => {
        const job = jobsById.get(sub.task_id);
        return canResubmitDeclinedTask(
          sub.submission_status,
          sub.task_status,
          job ? job.available : 1,
          sub.attempt_count
        );
      }),
    [rejectedSubmissions, jobsById]
  );

  const filteredJobs = useMemo(
    () => filterAvailableTasks(jobs, submissionByTaskId, activeTab, searchQuery),
    [jobs, submissionByTaskId, activeTab, searchQuery]
  );

  const selectViewMode = (mode: TaskViewMode, scrollToList = false) => {
    tgHaptics.selection();
    setViewMode(mode);
    if (scrollToList) {
      const el = document.getElementById("tasks-list-anchor");
      if (el) el.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Category Pills & Search at top (for Available Tasks) */}
      {viewMode === "available" && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            {TASK_CATEGORY_TABS.map((tab) => {
              const isActive = activeTab === tab;
              return (
                <button
                  key={tab}
                  onClick={() => {
                    tgHaptics.selection();
                    setActiveTab(tab);
                  }}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all duration-200 active:scale-95 ${
                    isActive
                      ? "bg-[#0284c7] text-white shadow-md shadow-sky-500/30"
                      : "bg-[#0c162e] text-slate-400 hover:text-white border border-white/5"
                  }`}
                >
                  {t.tasks.tabs[tab]}
                </button>
              );
            })}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3.5 rtl:left-auto rtl:right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.tasks.searchPlaceholder}
              aria-label={t.tasks.searchAria}
              className="w-full min-h-[44px] pl-9 pr-11 rtl:pl-11 rtl:pr-9 py-2.5 rounded-xl bg-[#0c162e] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400/70"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label={t.tasks.clearSearch}
                className="absolute right-1 rtl:right-auto rtl:left-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Hero Banner: Complete Tasks Earn More! with 3D Rocket */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#1e1b4b] via-[#2e1065] to-[#1e3a8a] border border-sky-400/30 p-5 shadow-2xl">
        <div className="absolute top-0 right-0 w-40 h-40 bg-sky-500/15 rounded-full blur-3xl pointer-events-none" />

        <div className="flex items-center gap-4 mb-3">
          <div className="shrink-0 -ml-1 rtl:ml-0 rtl:-mr-1">
            <img
              src={ASSETS_3D.rocket}
              alt="3D Rocket"
              className="w-16 h-16 object-contain drop-shadow-[0_10px_20px_rgba(56,189,248,0.5)] transform -rotate-12"
            />
          </div>
          <div>
            <h2 className="text-base font-black text-white tracking-tight leading-snug">
              {t.tasks.heroTitleLine1}<br />{t.tasks.heroTitleLine2}
            </h2>
            <p className="text-[11px] text-sky-200/80 mt-1 leading-snug">
              {t.tasks.heroSubtitle}
            </p>
          </div>
        </div>

        <button
          onClick={() => {
            tgHaptics.impact("light");
            setViewMode("available");
            const el = document.getElementById("tasks-list-anchor");
            if (el) el.scrollIntoView({ behavior: "smooth" });
          }}
          className="w-full min-h-[44px] py-2.5 rounded-xl btn-cyan-glow text-white font-extrabold text-xs shadow-lg transition active:scale-98"
        >
          {t.tasks.viewTasks}
        </button>
      </div>

      {/* Task Stats Section */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-1.5 text-xs font-bold text-white">
            <Sparkles className="w-3.5 h-3.5 text-[#38bdf8]" />
            <span>{t.tasks.taskStats}</span>
          </div>
          <button
            type="button"
            onClick={() => selectViewMode(viewMode === "completed" ? "available" : "completed", true)}
            className="min-h-[40px] text-xs font-bold text-[#38bdf8] flex items-center gap-0.5 cursor-pointer active:opacity-70"
          >
            <span>{viewMode === "available" ? t.tasks.myCompleted : t.tasks.availableTasks}</span>
            <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {/* Card 1: Completed Tasks */}
          <button
            type="button"
            onClick={() => selectViewMode("completed", true)}
            className={`card-glass-dark p-3 rounded-2xl flex flex-col items-center justify-center text-center transition active:scale-95 ${
              viewMode === "completed" ? "border-emerald-400/60 bg-emerald-500/10" : "hover:border-white/15"
            }`}
          >
            <div className="w-7 h-7 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center mb-1">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <span className="text-[11px] text-slate-400 font-medium">{t.tasks.statCompleted}</span>
            <span className="text-sm font-black text-white tabular-nums mt-0.5">{taskStats.completed}</span>
          </button>

          {/* Card 2: Task Earnings (from completed tasks) */}
          <button
            type="button"
            onClick={() => selectViewMode("completed", true)}
            className={`card-glass-dark p-3 rounded-2xl flex flex-col items-center justify-center text-center transition active:scale-95 ${
              viewMode === "completed" ? "border-amber-400/60 bg-amber-500/10" : "hover:border-white/15"
            }`}
          >
            <div className="w-7 h-7 rounded-xl bg-amber-500/15 text-amber-300 flex items-center justify-center mb-1">
              <img src={ASSETS_3D.starCoin} alt="" className="w-4 h-4 object-contain" />
            </div>
            <span className="text-[11px] text-slate-400 font-medium">{t.tasks.statEarned}</span>
            <span className="text-sm font-black text-emerald-400 tabular-nums mt-0.5">
              +{formatCoins(taskStats.earned)}
            </span>
          </button>

          {/* Card 3: Pending Review */}
          <button
            type="button"
            onClick={() => selectViewMode("pending", true)}
            className={`card-glass-dark p-3 rounded-2xl flex flex-col items-center justify-center text-center transition active:scale-95 ${
              viewMode === "pending" ? "border-amber-400/60 bg-amber-500/10" : "hover:border-white/15"
            }`}
          >
            <div className="w-7 h-7 rounded-xl bg-purple-500/15 text-purple-300 flex items-center justify-center mb-1">
              <Clock className="w-4 h-4" />
            </div>
            <span className="text-[11px] text-slate-400 font-medium">{t.tasks.statInReview}</span>
            <span className="text-sm font-black text-amber-400 tabular-nums mt-0.5">{taskStats.pending}</span>
          </button>
        </div>
      </div>

      {/* View Mode Tabs: Available | Pending | Completed (+ Declined if any) */}
      <div id="tasks-list-anchor" className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar pt-1">
        <button
          type="button"
          onClick={() => selectViewMode("available")}
          className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition active:scale-95 ${
            viewMode === "available"
              ? "bg-sky-500 text-white shadow-md shadow-sky-500/25"
              : "bg-[#0c162e] text-slate-400 border border-white/5 hover:text-white"
          }`}
        >
          {t.tasks.tabAvailable(totalAvailableCount)}
        </button>

        <button
          type="button"
          onClick={() => selectViewMode("pending")}
          className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition active:scale-95 flex items-center gap-1.5 ${
            viewMode === "pending"
              ? "bg-amber-500 text-slate-950 shadow-md shadow-amber-500/25"
              : "bg-[#0c162e] text-slate-400 border border-white/5 hover:text-white"
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          <span>{t.tasks.tabPending(taskStats.pending)}</span>
        </button>

        <button
          type="button"
          onClick={() => selectViewMode("completed")}
          className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition active:scale-95 flex items-center gap-1.5 ${
            viewMode === "completed"
              ? "bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/25"
              : "bg-[#0c162e] text-slate-400 border border-white/5 hover:text-white"
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>{t.tasks.tabCompleted(taskStats.completed)}</span>
        </button>

        {taskStats.rejected > 0 && (
          <button
            type="button"
            onClick={() => selectViewMode("rejected")}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition active:scale-95 flex items-center gap-1.5 ${
              viewMode === "rejected"
                ? "bg-rose-500 text-white shadow-md shadow-rose-500/25"
                : "bg-[#0c162e] text-slate-400 border border-white/5 hover:text-white"
            }`}
          >
            <XCircle className="w-3.5 h-3.5" />
            <span>{t.tasks.tabDeclined(taskStats.rejected)}</span>
          </button>
        )}
      </div>

      {/* Resubmittable Declined Tasks Alert inside Available view */}
      {viewMode === "available" && resubmittableRejected.length > 0 && (
        <button
          type="button"
          onClick={() => selectViewMode("rejected", true)}
          className="w-full min-h-[48px] rounded-2xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 flex items-center justify-between text-left rtl:text-right hover:bg-rose-500/15 transition active:scale-98"
        >
          <div className="flex items-center gap-2.5 min-w-0 pr-2 rtl:pr-0 rtl:pl-2">
            <RotateCcw className="w-4 h-4 text-rose-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-bold text-rose-200">
                {t.tasks.declinedAlertTitle(resubmittableRejected.length)}
              </div>
              <div className="text-[11px] text-rose-300/85 truncate">
                {t.tasks.declinedAlertSub}
              </div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-rose-300 shrink-0 rtl:rotate-180" />
        </button>
      )}

      {/* Task List / Submission History Content */}
      <div className="space-y-2.5">
        {loading ? (
          <PayvoraLoadingState message={t.tasks.loading} size="md" className="py-12" />
        ) : viewMode === "available" ? (
          filteredJobs.length === 0 ? (
            <div className="card-glass-dark p-7 text-center space-y-2.5">
              {searchQuery || activeTab !== "All" ? (
                <>
                  <p className="text-xs font-semibold text-white">{t.tasks.noMatch}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab("All");
                      setSearchQuery("");
                    }}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-sky-500/20 text-[#38bdf8] border border-sky-500/30 text-xs font-bold"
                  >
                    {t.tasks.resetFilters}
                  </button>
                </>
              ) : taskStats.pending > 0 || taskStats.completed > 0 || taskStats.rejected > 0 ? (
                <>
                  <CheckCircle2 className="w-7 h-7 text-sky-400 mx-auto" />
                  <p className="text-xs font-semibold text-white">{t.tasks.allCaughtUp}</p>
                  <p className="text-[11px] text-slate-400">
                    {t.tasks.allCaughtUpDesc}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    {taskStats.pending > 0 && (
                      <button
                        type="button"
                        onClick={() => selectViewMode("pending")}
                        className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-bold"
                      >
                        {t.tasks.viewPendingBtn(taskStats.pending)}
                      </button>
                    )}
                    {resubmittableRejected.length > 0 && (
                      <button
                        type="button"
                        onClick={() => selectViewMode("rejected")}
                        className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs font-bold"
                      >
                        {t.tasks.resubmitDeclinedBtn(resubmittableRejected.length)}
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <p className="text-xs text-slate-400">{t.tasks.noActiveTasks}</p>
              )}
            </div>
          ) : (
            filteredJobs.map((job) => {
              const categoryLabel = t.tasks.tabs[job.category as keyof typeof t.tasks.tabs] || job.category;
              const platform = detectTaskPlatform({
                category: job.category,
                title: job.title,
                description: job.description,
                targetUrl: job.targetUrl,
                verificationType: job.verificationType,
              });
              return (
                <motion.div
                  key={job.id}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => {
                    tgHaptics.impact("light");
                    navigate(`/tasks/${job.id}`);
                  }}
                  className="card-glass-dark p-3.5 flex items-center justify-between gap-3 cursor-pointer transition-all duration-200 group active:bg-[#0f1d3d] hover:border-sky-400/40"
                >
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <TaskPlatformBadge
                      category={job.category}
                      title={job.title}
                      description={job.description}
                      targetUrl={job.targetUrl}
                      verificationType={job.verificationType}
                      size="md"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap text-[11px]">
                        <span className={`font-bold ${getTaskPlatformAccentClass(platform)}`}>
                          {categoryLabel}
                        </span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span className="text-slate-400 flex items-center gap-1">
                          <Clock className="w-3 h-3 text-sky-400" />
                          <span>~{job.timeToComplete}</span>
                        </span>
                        {job.verificationType === "auto_telegram_join" && (
                          <span className="font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-500/25 px-1.5 py-0.5 rounded-md flex items-center gap-0.5">
                            <Zap className="w-2.5 h-2.5" />
                            <span>{t.tasks.instant}</span>
                          </span>
                        )}
                        {job.verificationType === "auto_cpa_postback" && (
                          <span className="font-bold text-sky-300 flex items-center gap-0.5">
                            <Zap className="w-3 h-3" />
                            <span>{t.tasks.autoPostbackLabel ?? "Auto Verify"}</span>
                          </span>
                        )}
                        {getTaskDeviceBadges(job.allowedDevices).map((dev) => (
                          <span
                            key={dev}
                            className="font-semibold text-violet-300 bg-violet-500/15 border border-violet-500/25 px-1.5 py-0.5 rounded-md flex items-center gap-0.5"
                          >
                            {dev === "desktop" ? (
                              <Monitor className="w-2.5 h-2.5" />
                            ) : (
                              <Smartphone className="w-2.5 h-2.5" />
                            )}
                            <span>{formatDeviceLabel(dev)}</span>
                          </span>
                        ))}
                      </div>

                      <h3 className="text-sm font-bold text-white truncate group-hover:text-[#38bdf8] transition-colors">
                        {job.title}
                      </h3>

                      <div className="flex items-center gap-2 text-[11px] mt-1">
                        <span className="text-slate-400">
                          {t.tasks.slotsLeft(job.available, job.total)}
                        </span>
                        {(job.pendingCount ?? 0) > 0 && (
                          <span className="text-amber-300/90">
                            · {t.tasks.inReviewCount(job.pendingCount ?? 0)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Reward & Arrow */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-xs font-extrabold text-emerald-400 tabular-nums">
                      {job.pay}
                    </span>
                    <ChevronRight className="w-4 h-4 text-slate-400 rtl:rotate-180" />
                  </div>
                </motion.div>
              );
            })
          )
        ) : viewMode === "pending" ? (
          <>
            {pendingSubmissions.length > 0 && (
              <div className="rounded-2xl bg-amber-500/10 border border-amber-500/25 px-3.5 py-2.5 flex items-center justify-between text-xs">
                <span className="text-amber-200 font-semibold">
                  {t.tasks.awaitingReview(pendingSubmissions.length)}
                </span>
                <span className="text-amber-300 font-extrabold tabular-nums">
                  {t.tasks.pendingAmount(formatCoins(taskStats.pendingAmount))}
                </span>
              </div>
            )}

            {pendingSubmissions.length === 0 ? (
              <div className="card-glass-dark p-8 text-center space-y-2">
                <Clock className="w-8 h-8 text-amber-400/70 mx-auto" />
                <p className="text-xs font-semibold text-white">{t.tasks.noPendingTitle}</p>
                <p className="text-[11px] text-slate-400">
                  {t.tasks.noPendingDesc}
                </p>
              </div>
            ) : (
              pendingSubmissions.map((sub) => {
                const job = jobsById.get(sub.task_id);
                const platform = detectTaskPlatform({
                  category: sub.task_category,
                  title: sub.task_title,
                  targetUrl: sub.task_target_url || job?.targetUrl,
                  verificationType: job?.verificationType,
                });
                return (
                <motion.div
                  key={sub.submission_id}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => {
                    tgHaptics.impact("light");
                    navigate(`/tasks/${sub.task_id}`);
                  }}
                  className="card-glass-dark p-3.5 flex items-center justify-between gap-3 cursor-pointer border-amber-500/20 hover:border-amber-400/40 transition-all"
                >
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <TaskPlatformBadge
                      category={sub.task_category}
                      title={sub.task_title}
                      targetUrl={sub.task_target_url || job?.targetUrl}
                      verificationType={job?.verificationType}
                      size="md"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1 text-[11px]">
                        <span className={`font-bold ${getTaskPlatformAccentClass(platform)}`}>
                          {t.tasks.tabs[sub.task_category as keyof typeof t.tasks.tabs] || sub.task_category}
                        </span>
                        <span className="font-bold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/25">
                          {t.tasks.pendingReviewBadge}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-white truncate">{sub.task_title}</h3>
                      <div className="text-[11px] text-slate-400 mt-1">
                        {t.tasks.submittedOn(formatLocaleDate(sub.submitted_at, lang))}
                      </div>
                    </div>
                  </div>
                  <div className="text-right rtl:text-left shrink-0 flex items-center gap-1.5">
                    <span className="text-xs font-extrabold text-amber-300 tabular-nums">
                      +{formatCoins(sub.task_reward)}
                    </span>
                    <ChevronRight className="w-4 h-4 text-slate-400 rtl:rotate-180" />
                  </div>
                </motion.div>
                );
              })
            )}
          </>
        ) : viewMode === "completed" ? (
          <>
            {completedSubmissions.length > 0 && (
              <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/25 px-3.5 py-2.5 flex items-center justify-between text-xs">
                <span className="text-emerald-200 font-semibold">
                  {t.tasks.completedCountLabel(completedSubmissions.length)}
                </span>
                <span className="text-emerald-300 font-extrabold tabular-nums">
                  {t.tasks.totalEarnedLabel(formatCoins(taskStats.earned))}
                </span>
              </div>
            )}

            {completedSubmissions.length === 0 ? (
              <div className="card-glass-dark p-8 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-400/70 mx-auto" />
                <p className="text-xs font-semibold text-white">{t.tasks.noCompletedTitle}</p>
                <p className="text-[11px] text-slate-400">
                  {t.tasks.noCompletedDesc}
                </p>
              </div>
            ) : (
              completedSubmissions.map((sub) => {
                const earnedAmt = Number(sub.earned_amount || sub.task_reward || 0);
                const job = jobsById.get(sub.task_id);
                const platform = detectTaskPlatform({
                  category: sub.task_category,
                  title: sub.task_title,
                  targetUrl: sub.task_target_url || job?.targetUrl,
                  verificationType: job?.verificationType,
                });
                return (
                  <motion.div
                    key={sub.submission_id}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => {
                      tgHaptics.impact("light");
                      navigate(`/tasks/${sub.task_id}`);
                    }}
                    className="card-glass-dark p-3.5 flex items-center justify-between gap-3 cursor-pointer border-emerald-500/20 hover:border-emerald-400/40 transition-all"
                  >
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <TaskPlatformBadge
                        category={sub.task_category}
                        title={sub.task_title}
                        targetUrl={sub.task_target_url || job?.targetUrl}
                        verificationType={job?.verificationType}
                        size="md"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1 text-[11px]">
                          <span className={`font-bold ${getTaskPlatformAccentClass(platform)}`}>
                            {t.tasks.tabs[sub.task_category as keyof typeof t.tasks.tabs] || sub.task_category}
                          </span>
                          <span className="font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
                            {t.tasks.approvedBadge}
                          </span>
                        </div>
                        <h3 className="text-sm font-bold text-white truncate">{sub.task_title}</h3>
                        <div className="text-[11px] text-slate-400 mt-1">
                          {t.tasks.completedOn(formatLocaleDate(sub.reviewed_at || sub.submitted_at, lang))}
                        </div>
                      </div>
                    </div>
                    <div className="text-right rtl:text-left shrink-0 flex items-center gap-1.5">
                      <span className="text-xs font-extrabold text-emerald-400 tabular-nums">
                        +{formatCoins(earnedAmt)}
                      </span>
                      <ChevronRight className="w-4 h-4 text-slate-400 rtl:rotate-180" />
                    </div>
                  </motion.div>
                );
              })
            )}
          </>
        ) : (
          rejectedSubmissions.map((sub) => {
            const job = jobsById.get(sub.task_id);
            const attemptCount = Number(sub.attempt_count || 1);
            const canResubmit = canResubmitDeclinedTask(
              sub.submission_status,
              sub.task_status,
              job ? job.available : 1,
              attemptCount
            );
            const maxReached = attemptCount >= MAX_TASK_RESUBMISSION_ATTEMPTS;
            const platform = detectTaskPlatform({
              category: sub.task_category,
              title: sub.task_title,
              targetUrl: sub.task_target_url || job?.targetUrl,
              verificationType: job?.verificationType,
            });

            return (
              <motion.div
                key={sub.submission_id}
                whileTap={{ scale: 0.98 }}
                onClick={() => {
                  tgHaptics.impact("light");
                  navigate(`/tasks/${sub.task_id}`);
                }}
                className="card-glass-dark p-3.5 flex items-center justify-between gap-3 cursor-pointer border-rose-500/20 hover:border-rose-400/40 transition-all"
              >
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <TaskPlatformBadge
                    category={sub.task_category}
                    title={sub.task_title}
                    targetUrl={sub.task_target_url || job?.targetUrl}
                    verificationType={job?.verificationType}
                    size="md"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1 text-[11px]">
                      <span className={`font-bold ${getTaskPlatformAccentClass(platform)}`}>
                        {t.tasks.tabs[sub.task_category as keyof typeof t.tasks.tabs] || sub.task_category}
                      </span>
                      <span className="font-bold px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 border border-rose-500/25">
                        {t.tasks.declinedBadge}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-white truncate">{sub.task_title}</h3>
                    <div className="text-[11px] text-rose-300/90 mt-1 truncate">
                      {sub.admin_comment || t.tasks.reviewedOn(formatLocaleDate(sub.reviewed_at || sub.submitted_at, lang))}
                    </div>
                    <div
                      className={`text-[11px] font-semibold mt-1 ${
                        canResubmit ? "text-sky-300" : "text-slate-400"
                      }`}
                    >
                      {canResubmit
                        ? t.tasks.tapFixResubmit
                        : maxReached
                        ? t.tasks.maxAttemptsReached(MAX_TASK_RESUBMISSION_ATTEMPTS)
                        : t.tasks.noLongerAccepting}
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 rtl:rotate-180" />
              </motion.div>
            );
          })
        )}
      </div>
    </div>
  );
}
