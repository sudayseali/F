import React, { useState, useMemo, useEffect, useCallback } from "react";
import { ChevronRight, CheckCircle2, Clock, XCircle, Zap, Search, X, RotateCcw, Smartphone, Monitor } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useTelegram } from "../contexts/TelegramContext";
import { tgHaptics } from "../lib/telegram";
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
  }, [location, user?.uuid, clientDevice]);

  useEffect(() => {
    let active = true;
    const isMounted = () => active;

    fetchTasksAndHistory(isMounted);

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
    <div className="space-y-5 pb-4">
      {/* Page Title */}
      <section className="pt-1 space-y-1">
        <h1
          className="text-2xl font-bold text-[#F5F7FA] tracking-[-0.025em]"
          style={{ fontFamily: "var(--font-display)" }}
        >
          {t.nav.tasks}
        </h1>
        <p className="text-[13px] text-[#98A2B3] leading-relaxed">
          {t.tasks.heroSubtitle}
        </p>
      </section>

      {/* Clean 3-Column Summary Strip */}
      <section className="surface-card grid grid-cols-3 divide-x divide-white/[0.06] rtl:divide-x-reverse overflow-hidden">
        <button
          type="button"
          onClick={() => selectViewMode("completed", true)}
          className={`p-3.5 text-left rtl:text-right transition-colors cursor-pointer ${
            viewMode === "completed" ? "bg-white/[0.04]" : "hover:bg-white/[0.025]"
          }`}
        >
          <span className="text-[11px] text-[#98A2B3] font-medium block truncate">
            {t.tasks.statCompleted}
          </span>
          <span
            className="text-lg font-bold text-[#F5F7FA] tabular-nums mt-0.5 block"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {taskStats.completed}
          </span>
        </button>

        <button
          type="button"
          onClick={() => selectViewMode("completed", true)}
          className="p-3.5 text-left rtl:text-right hover:bg-white/[0.025] transition-colors cursor-pointer"
        >
          <span className="text-[11px] text-[#98A2B3] font-medium block truncate">
            {t.tasks.statEarned}
          </span>
          <span
            className="text-lg font-bold text-[#22C58B] tabular-nums mt-0.5 block truncate"
            style={{ fontFamily: "var(--font-display)" }}
          >
            +{formatCoins(taskStats.earned)}
          </span>
        </button>

        <button
          type="button"
          onClick={() => selectViewMode("pending", true)}
          className={`p-3.5 text-left rtl:text-right transition-colors cursor-pointer ${
            viewMode === "pending" ? "bg-white/[0.04]" : "hover:bg-white/[0.025]"
          }`}
        >
          <span className="text-[11px] text-[#98A2B3] font-medium block truncate">
            {t.tasks.statInReview}
          </span>
          <span
            className="text-lg font-bold text-[#E5A93B] tabular-nums mt-0.5 block"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {taskStats.pending}
          </span>
        </button>
      </section>

      {/* View Mode Tabs */}
      <div id="tasks-list-anchor" className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
        <button
          type="button"
          onClick={() => selectViewMode("available")}
          className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
            viewMode === "available"
              ? "bg-[#F5F7FA] text-[#0B0D10]"
              : "bg-[#12151A] text-[#98A2B3] border border-white/[0.07] hover:text-[#F5F7FA]"
          }`}
        >
          {t.tasks.tabAvailable(totalAvailableCount)}
        </button>

        <button
          type="button"
          onClick={() => selectViewMode("pending")}
          className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors flex items-center gap-1.5 cursor-pointer ${
            viewMode === "pending"
              ? "bg-[#F5F7FA] text-[#0B0D10]"
              : "bg-[#12151A] text-[#98A2B3] border border-white/[0.07] hover:text-[#F5F7FA]"
          }`}
        >
          <span>{t.tasks.tabPending(taskStats.pending)}</span>
        </button>

        <button
          type="button"
          onClick={() => selectViewMode("completed")}
          className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors flex items-center gap-1.5 cursor-pointer ${
            viewMode === "completed"
              ? "bg-[#F5F7FA] text-[#0B0D10]"
              : "bg-[#12151A] text-[#98A2B3] border border-white/[0.07] hover:text-[#F5F7FA]"
          }`}
        >
          <span>{t.tasks.tabCompleted(taskStats.completed)}</span>
        </button>

        {taskStats.rejected > 0 && (
          <button
            type="button"
            onClick={() => selectViewMode("rejected")}
            className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors flex items-center gap-1.5 cursor-pointer ${
              viewMode === "rejected"
                ? "bg-[#E55B65] text-white"
                : "bg-[#12151A] text-[#F07A82] border border-[#E55B65]/25 hover:bg-[#E55B65]/10"
            }`}
          >
            <span>{t.tasks.tabDeclined(taskStats.rejected)}</span>
          </button>
        )}
      </div>

      {/* Search & Categories for Available */}
      {viewMode === "available" && (
        <div className="space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-[#667085] absolute left-3.5 rtl:left-auto rtl:right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.tasks.searchPlaceholder}
              aria-label={t.tasks.searchAria}
              className="w-full min-h-[44px] pl-10 pr-10 rtl:pl-10 rtl:pr-10 py-2.5 rounded-xl bg-[#12151A] border border-white/[0.08] text-xs text-[#F5F7FA] placeholder:text-[#667085] focus:outline-none focus:border-white/25 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label={t.tasks.clearSearch}
                className="absolute right-1 rtl:right-auto rtl:left-1 top-1/2 -translate-y-1/2 min-w-[38px] min-h-[38px] flex items-center justify-center text-[#98A2B3] hover:text-[#F5F7FA] rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 overflow-x-auto pb-0.5 border-b border-white/[0.06] no-scrollbar">
            {TASK_CATEGORY_TABS.map((tab) => {
              const isActive = activeTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    tgHaptics.selection();
                    setActiveTab(tab);
                  }}
                  className={`relative pb-2.5 pt-1 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    isActive
                      ? "text-[#F5F7FA]"
                      : "text-[#667085] hover:text-[#98A2B3]"
                  }`}
                >
                  {t.tasks.tabs[tab]}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-[#F5F7FA]"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Resubmittable Declined Alert */}
      {viewMode === "available" && resubmittableRejected.length > 0 && (
        <button
          type="button"
          onClick={() => selectViewMode("rejected", true)}
          className="w-full min-h-[48px] rounded-xl bg-[#E55B65]/10 border border-[#E55B65]/25 px-3.5 py-3 flex items-center justify-between text-left rtl:text-right hover:bg-[#E55B65]/15 transition cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0 pr-2 rtl:pr-0 rtl:pl-2">
            <RotateCcw className="w-4 h-4 text-[#E55B65] shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#F5F7FA]">
                {t.tasks.declinedAlertTitle(resubmittableRejected.length)}
              </div>
              <div className="text-[11px] text-[#F4B4B8] truncate">
                {t.tasks.declinedAlertSub}
              </div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-[#F07A82] shrink-0 rtl:rotate-180" />
        </button>
      )}

      {/* Task List */}
      <div>
        {loading ? (
          <PayvoraLoadingState message={t.tasks.loading} size="md" className="py-12" />
        ) : viewMode === "available" ? (
          filteredJobs.length === 0 ? (
            <div className="surface-card p-8 text-center space-y-2.5">
              {searchQuery || activeTab !== "All" ? (
                <>
                  <p className="text-sm font-semibold text-[#F5F7FA]">{t.tasks.noMatch}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab("All");
                      setSearchQuery("");
                    }}
                    className="btn-secondary min-h-[40px] px-4 rounded-xl text-xs cursor-pointer"
                  >
                    {t.tasks.resetFilters}
                  </button>
                </>
              ) : taskStats.pending > 0 || taskStats.completed > 0 || taskStats.rejected > 0 ? (
                <>
                  <CheckCircle2 className="w-6 h-6 text-[#22C58B] mx-auto" strokeWidth={1.8} />
                  <p className="text-sm font-semibold text-[#F5F7FA]">{t.tasks.allCaughtUp}</p>
                  <p className="text-xs text-[#98A2B3] leading-relaxed">
                    {t.tasks.allCaughtUpDesc}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    {taskStats.pending > 0 && (
                      <button
                        type="button"
                        onClick={() => selectViewMode("pending")}
                        className="btn-secondary min-h-[40px] px-3.5 rounded-xl text-xs cursor-pointer"
                      >
                        {t.tasks.viewPendingBtn(taskStats.pending)}
                      </button>
                    )}
                    {resubmittableRejected.length > 0 && (
                      <button
                        type="button"
                        onClick={() => selectViewMode("rejected")}
                        className="min-h-[40px] px-3.5 rounded-xl bg-[#E55B65]/15 text-[#F4B4B8] border border-[#E55B65]/25 text-xs font-semibold cursor-pointer"
                      >
                        {t.tasks.resubmitDeclinedBtn(resubmittableRejected.length)}
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <p className="text-xs text-[#98A2B3]">{t.tasks.noActiveTasks}</p>
              )}
            </div>
          ) : (
            <div className="surface-card divide-y divide-white/[0.06] overflow-hidden">
              {filteredJobs.map((job) => {
                const categoryLabel = t.tasks.tabs[job.category as keyof typeof t.tasks.tabs] || job.category;
                const platform = detectTaskPlatform({
                  category: job.category,
                  title: job.title,
                  description: job.description,
                  targetUrl: job.targetUrl,
                  verificationType: job.verificationType,
                });
                return (
                  <button
                    key={job.id}
                    type="button"
                    onClick={() => {
                      tgHaptics.impact("light");
                      navigate(`/tasks/${job.id}`);
                    }}
                    className="w-full text-left rtl:text-right p-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-white/[0.025] active:bg-white/[0.04] transition-colors"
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
                        <h3 className="text-[14px] font-semibold text-[#F5F7FA] truncate tracking-[-0.01em]">
                          {job.title}
                        </h3>

                        <div className="flex items-center gap-1.5 mt-0.5 flex-wrap text-xs text-[#98A2B3]">
                          <span className={`font-medium ${getTaskPlatformAccentClass(platform)}`}>
                            {categoryLabel}
                          </span>
                          <span className="text-[#667085]" aria-hidden="true">·</span>
                          <span className="tabular-nums">~{job.timeToComplete}</span>
                          {job.verificationType === "auto_telegram_join" && (
                            <>
                              <span className="text-[#667085]" aria-hidden="true">·</span>
                              <span className="text-[#22C58B] font-medium inline-flex items-center gap-0.5">
                                <Zap className="w-3 h-3" />
                                {t.tasks.instant}
                              </span>
                            </>
                          )}
                          {job.verificationType === "auto_cpa_postback" && (
                            <>
                              <span className="text-[#667085]" aria-hidden="true">·</span>
                              <span className="text-[#3B82F6] font-medium inline-flex items-center gap-0.5">
                                <Zap className="w-3 h-3" />
                                {t.tasks.autoPostbackLabel ?? "Auto Verify"}
                              </span>
                            </>
                          )}
                          {getTaskDeviceBadges(job.allowedDevices).map((dev) => (
                            <span
                              key={dev}
                              className="inline-flex items-center gap-0.5 text-[#98A2B3]"
                            >
                              <span className="text-[#667085] mr-1" aria-hidden="true">·</span>
                              {dev === "desktop" ? (
                                <Monitor className="w-3 h-3" />
                              ) : (
                                <Smartphone className="w-3 h-3" />
                              )}
                              <span>{formatDeviceLabel(dev)}</span>
                            </span>
                          ))}
                        </div>

                        <div className="text-[11px] text-[#667085] mt-0.5 tabular-nums">
                          {t.tasks.slotsLeft(job.available, job.total)}
                          {(job.pendingCount ?? 0) > 0 && (
                            <span className="text-[#E5A93B]">
                              {" "}· {t.tasks.inReviewCount(job.pendingCount ?? 0)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[13px] font-semibold text-[#22C58B] tabular-nums">
                        {job.pay}
                      </span>
                      <ChevronRight className="w-4 h-4 text-[#667085] rtl:rotate-180" />
                    </div>
                  </button>
                );
              })}
            </div>
          )
        ) : viewMode === "pending" ? (
          <div className="space-y-3">
            {pendingSubmissions.length > 0 && (
              <div className="flex items-center justify-between text-xs px-0.5 text-[#98A2B3]">
                <span>{t.tasks.awaitingReview(pendingSubmissions.length)}</span>
                <span className="text-[#E5A93B] font-semibold tabular-nums">
                  {t.tasks.pendingAmount(formatCoins(taskStats.pendingAmount))}
                </span>
              </div>
            )}

            {pendingSubmissions.length === 0 ? (
              <div className="surface-card p-8 text-center space-y-2">
                <Clock className="w-6 h-6 text-[#667085] mx-auto" strokeWidth={1.75} />
                <p className="text-sm font-semibold text-[#F5F7FA]">{t.tasks.noPendingTitle}</p>
                <p className="text-xs text-[#98A2B3]">{t.tasks.noPendingDesc}</p>
              </div>
            ) : (
              <div className="surface-card divide-y divide-white/[0.06] overflow-hidden">
                {pendingSubmissions.map((sub) => {
                  const job = jobsById.get(sub.task_id);
                  const platform = detectTaskPlatform({
                    category: sub.task_category,
                    title: sub.task_title,
                    targetUrl: sub.task_target_url || job?.targetUrl,
                    verificationType: job?.verificationType,
                  });
                  return (
                    <button
                      key={sub.submission_id}
                      type="button"
                      onClick={() => {
                        tgHaptics.impact("light");
                        navigate(`/tasks/${sub.task_id}`);
                      }}
                      className="w-full text-left rtl:text-right p-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-white/[0.025] transition-colors"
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
                          <h3 className="text-[14px] font-semibold text-[#F5F7FA] truncate">
                            {sub.task_title}
                          </h3>
                          <div className="text-xs text-[#667085] mt-0.5 truncate">
                            <span className={`font-medium ${getTaskPlatformAccentClass(platform)}`}>
                              {t.tasks.tabs[sub.task_category as keyof typeof t.tasks.tabs] || sub.task_category}
                            </span>
                            <span> · </span>
                            <span className="text-[#E5A93B] font-medium">{t.tasks.pendingReviewBadge}</span>
                            <span> · </span>
                            <span>{t.tasks.submittedOn(formatLocaleDate(sub.submitted_at, lang))}</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[13px] font-semibold text-[#E5A93B] tabular-nums">
                          +{formatCoins(sub.task_reward)}
                        </span>
                        <ChevronRight className="w-4 h-4 text-[#667085] rtl:rotate-180" />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : viewMode === "completed" ? (
          <div className="space-y-3">
            {completedSubmissions.length > 0 && (
              <div className="flex items-center justify-between text-xs px-0.5 text-[#98A2B3]">
                <span>{t.tasks.completedCountLabel(completedSubmissions.length)}</span>
                <span className="text-[#22C58B] font-semibold tabular-nums">
                  {t.tasks.totalEarnedLabel(formatCoins(taskStats.earned))}
                </span>
              </div>
            )}

            {completedSubmissions.length === 0 ? (
              <div className="surface-card p-8 text-center space-y-2">
                <CheckCircle2 className="w-6 h-6 text-[#667085] mx-auto" strokeWidth={1.75} />
                <p className="text-sm font-semibold text-[#F5F7FA]">{t.tasks.noCompletedTitle}</p>
                <p className="text-xs text-[#98A2B3]">{t.tasks.noCompletedDesc}</p>
              </div>
            ) : (
              <div className="surface-card divide-y divide-white/[0.06] overflow-hidden">
                {completedSubmissions.map((sub) => {
                  const earnedAmt = Number(sub.earned_amount || sub.task_reward || 0);
                  const job = jobsById.get(sub.task_id);
                  const platform = detectTaskPlatform({
                    category: sub.task_category,
                    title: sub.task_title,
                    targetUrl: sub.task_target_url || job?.targetUrl,
                    verificationType: job?.verificationType,
                  });
                  return (
                    <button
                      key={sub.submission_id}
                      type="button"
                      onClick={() => {
                        tgHaptics.impact("light");
                        navigate(`/tasks/${sub.task_id}`);
                      }}
                      className="w-full text-left rtl:text-right p-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-white/[0.025] transition-colors"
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
                          <h3 className="text-[14px] font-semibold text-[#F5F7FA] truncate">
                            {sub.task_title}
                          </h3>
                          <div className="text-xs text-[#667085] mt-0.5 truncate">
                            <span className={`font-medium ${getTaskPlatformAccentClass(platform)}`}>
                              {t.tasks.tabs[sub.task_category as keyof typeof t.tasks.tabs] || sub.task_category}
                            </span>
                            <span> · </span>
                            <span className="text-[#22C58B] font-medium">{t.tasks.approvedBadge}</span>
                            <span> · </span>
                            <span>{t.tasks.completedOn(formatLocaleDate(sub.reviewed_at || sub.submitted_at, lang))}</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[13px] font-semibold text-[#22C58B] tabular-nums">
                          +{formatCoins(earnedAmt)}
                        </span>
                        <ChevronRight className="w-4 h-4 text-[#667085] rtl:rotate-180" />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="surface-card divide-y divide-white/[0.06] overflow-hidden">
            {rejectedSubmissions.map((sub) => {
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
                <button
                  key={sub.submission_id}
                  type="button"
                  onClick={() => {
                    tgHaptics.impact("light");
                    navigate(`/tasks/${sub.task_id}`);
                  }}
                  className="w-full text-left rtl:text-right p-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-white/[0.025] transition-colors"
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
                      <h3 className="text-[14px] font-semibold text-[#F5F7FA] truncate">
                        {sub.task_title}
                      </h3>
                      <div className="text-xs text-[#667085] mt-0.5 truncate">
                        <span className={`font-medium ${getTaskPlatformAccentClass(platform)}`}>
                          {t.tasks.tabs[sub.task_category as keyof typeof t.tasks.tabs] || sub.task_category}
                        </span>
                        <span> · </span>
                        <span className="text-[#E55B65] font-medium">{t.tasks.declinedBadge}</span>
                      </div>
                      <div className="text-xs text-[#F4B4B8] mt-0.5 truncate">
                        {sub.admin_comment || t.tasks.reviewedOn(formatLocaleDate(sub.reviewed_at || sub.submitted_at, lang))}
                      </div>
                      <div
                        className={`text-[11px] font-medium mt-0.5 ${
                          canResubmit ? "text-[#3B82F6]" : "text-[#667085]"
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
                  <ChevronRight className="w-4 h-4 text-[#667085] shrink-0 rtl:rotate-180" />
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
