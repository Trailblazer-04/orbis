"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  deleteTimeEntryAction,
  logManualTimeAction,
  startTimeTimerAction,
  stopTimeTimerAction,
} from "@/app/dashboard/time-tracking/actions";
import type { TimeEntry } from "@/lib/validations/consulting";

type EngagementOption = {
  id: string;
  engagement_number: string;
  title: string;
  client_name: string;
  hourly_rate: number;
  status: string;
};

type TaskOption = {
  id: string;
  engagement_id: string;
  title: string;
  assigned_to: string | null;
};

type StaffOption = { userId: string; name: string };

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

function formatHours(minutes: number) {
  const hours = minutes / 60;
  return `${hours.toFixed(2)} hrs`;
}

function formatElapsed(startedAt: string, nowMs: number) {
  const totalSeconds = Math.max(
    0,
    Math.floor((nowMs - new Date(startedAt).getTime()) / 1000),
  );
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function TimeTracking({
  entries: initialEntries,
  engagements,
  tasks,
  staff,
  currentUserId,
  canViewAll,
  loadError,
}: {
  entries: TimeEntry[];
  engagements: EngagementOption[];
  tasks: TaskOption[];
  staff: StaffOption[];
  currentUserId: string;
  canViewAll: boolean;
  loadError: string | null;
}) {
  const router = useRouter();
  const [entries, setEntries] = useState<TimeEntry[]>(initialEntries);
  const [mode, setMode] = useState<"timer" | "manual">("timer");
  const [selectedEngagementId, setSelectedEngagementId] = useState(
    engagements[0]?.id ?? "",
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitLock = useRef(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const activeTimer = entries.find(
    (entry) =>
      entry.user_id === currentUserId &&
      entry.started_at !== null &&
      entry.ended_at === null,
  );

  useEffect(() => {
    if (!activeTimer) return;
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [activeTimer]);

  const engagementById = useMemo(
    () => new Map(engagements.map((item) => [item.id, item])),
    [engagements],
  );
  const taskById = useMemo(
    () => new Map(tasks.map((item) => [item.id, item])),
    [tasks],
  );
  const staffById = useMemo(
    () => new Map(staff.map((item) => [item.userId, item.name])),
    [staff],
  );

  const tasksForEngagement = useMemo(
    () =>
      tasks.filter((task) => task.engagement_id === selectedEngagementId),
    [tasks, selectedEngagementId],
  );

  const completedEntries = useMemo(
    () => entries.filter((entry) => entry.ended_at !== null),
    [entries],
  );

  const myMinutes = completedEntries
    .filter((entry) => entry.user_id === currentUserId)
    .reduce((sum, entry) => sum + entry.duration_minutes, 0);
  const totalMinutes = completedEntries.reduce(
    (sum, entry) => sum + entry.duration_minutes,
    0,
  );
  const billableMinutes = completedEntries
    .filter((entry) => entry.is_billable)
    .reduce((sum, entry) => sum + entry.duration_minutes, 0);
  const billableValue = completedEntries
    .filter((entry) => entry.is_billable)
    .reduce(
      (sum, entry) =>
        sum + (entry.duration_minutes / 60) * Number(entry.hourly_rate),
      0,
    );

  const hoursByProject = useMemo(() => {
    const map = new Map<string, { title: string; minutes: number; billable: number }>();
    for (const entry of completedEntries) {
      const engagement = engagementById.get(entry.engagement_id);
      const current = map.get(entry.engagement_id) ?? {
        title: engagement ? `${engagement.title} (${engagement.client_name})` : "Engagement",
        minutes: 0,
        billable: 0,
      };
      current.minutes += entry.duration_minutes;
      if (entry.is_billable) {
        current.billable +=
          (entry.duration_minutes / 60) * Number(entry.hourly_rate);
      }
      map.set(entry.engagement_id, current);
    }
    return Array.from(map.values()).sort((a, b) => b.minutes - a.minutes);
  }, [completedEntries, engagementById]);

  const hoursByMember = useMemo(() => {
    const map = new Map<string, { name: string; minutes: number; billable: number }>();
    for (const entry of completedEntries) {
      const current = map.get(entry.user_id) ?? {
        name: staffById.get(entry.user_id) ?? "Consultant",
        minutes: 0,
        billable: 0,
      };
      current.minutes += entry.duration_minutes;
      if (entry.is_billable) {
        current.billable +=
          (entry.duration_minutes / 60) * Number(entry.hourly_rate);
      }
      map.set(entry.user_id, current);
    }
    return Array.from(map.values()).sort((a, b) => b.minutes - a.minutes);
  }, [completedEntries, staffById]);

  async function handleStartOrManual(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitLock.current) return;

    submitLock.current = true;
    setIsSubmitting(true);
    setFeedback(null);

    try {
      const formData = new FormData(event.currentTarget);
      const result =
        mode === "timer"
          ? await startTimeTimerAction(formData)
          : await logManualTimeAction(formData);

      if (!result.success) {
        setFeedback({ type: "error", text: result.message });
        return;
      }

      if (result.entry) {
        setEntries((current) => [result.entry!, ...current]);
      }
      event.currentTarget.reset();
      setFeedback({
        type: "success",
        text: result.message ?? "Time recorded.",
      });
      router.refresh();
    } catch (error) {
      setFeedback({
        type: "error",
        text:
          error instanceof Error ? error.message : "Could not record time.",
      });
    } finally {
      submitLock.current = false;
      setIsSubmitting(false);
    }
  }

  async function handleStopTimer() {
    if (!activeTimer || submitLock.current) return;
    submitLock.current = true;
    setIsSubmitting(true);
    setFeedback(null);

    try {
      const result = await stopTimeTimerAction(activeTimer.id);
      if (!result.success) {
        setFeedback({ type: "error", text: result.message });
        return;
      }
      if (result.entry) {
        setEntries((current) =>
          current.map((item) =>
            item.id === result.entry!.id ? result.entry! : item,
          ),
        );
      }
      setFeedback({ type: "success", text: "Timer stopped and saved." });
      router.refresh();
    } finally {
      submitLock.current = false;
      setIsSubmitting(false);
    }
  }

  async function handleDelete(entryId: string) {
    if (submitLock.current) return;
    submitLock.current = true;
    setFeedback(null);

    try {
      const result = await deleteTimeEntryAction(entryId);
      if (!result.success) {
        setFeedback({ type: "error", text: result.message });
        return;
      }
      setEntries((current) => current.filter((item) => item.id !== entryId));
      setFeedback({ type: "success", text: "Time entry removed." });
      router.refresh();
    } finally {
      submitLock.current = false;
    }
  }

  return (
    <section className="settings-page">
      <header className="service-page-header">
        <div>
          <p className="overview-eyebrow">CONSULTING TIME</p>
          <h1>Time tracking</h1>
          <p className="service-page-subtitle">
            Start a live work timer or log hours manually against client
            engagements and tasks.
          </p>
        </div>
      </header>

      {loadError && (
        <p className="customer-page-error" role="alert">
          {loadError}
        </p>
      )}

      {feedback && (
        <p
          className={
            feedback.type === "success"
              ? "settings-success-notice"
              : "customer-page-error"
          }
          role={feedback.type === "error" ? "alert" : "status"}
        >
          {feedback.text}
        </p>
      )}

      <div className="service-summary-strip">
        <article className="settings-stat-box">
          <dt>Your logged hours</dt>
          <dd>{formatHours(myMinutes)}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>{canViewAll ? "Total team hours" : "Billable hours"}</dt>
          <dd>{formatHours(canViewAll ? totalMinutes : billableMinutes)}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>Billable hours</dt>
          <dd>{formatHours(billableMinutes)}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>Billable value</dt>
          <dd>{currencyFormatter.format(billableValue)}</dd>
        </article>
      </div>

      {activeTimer ? (
        <article className="settings-card time-active-card">
          <div className="settings-card-header">
            <div>
              <p className="overview-eyebrow">TIMER RUNNING</p>
              <h2>
                {activeTimer.started_at
                  ? formatElapsed(activeTimer.started_at, nowMs)
                  : "00:00:00"}
              </h2>
              <p>
                {engagementById.get(activeTimer.engagement_id)?.title ??
                  "Engagement"}{" "}
                · {activeTimer.description}
              </p>
            </div>
            <button
              className="customer-danger-button"
              disabled={isSubmitting}
              onClick={handleStopTimer}
              type="button"
            >
              {isSubmitting ? "Stopping..." : "Stop timer"}
            </button>
          </div>
        </article>
      ) : (
        <article className="settings-card">
          <div className="settings-card-header">
            <div>
              <h2>Record work time</h2>
              <p>
                Track work in real time or enter completed hours manually.
              </p>
            </div>
            <div className="appointment-filter-tabs">
              <button
                className={`appointment-tab${mode === "timer" ? " is-active" : ""}`}
                onClick={() => setMode("timer")}
                type="button"
              >
                Live timer
              </button>
              <button
                className={`appointment-tab${mode === "manual" ? " is-active" : ""}`}
                onClick={() => setMode("manual")}
                type="button"
              >
                Manual entry
              </button>
            </div>
          </div>

          <form className="settings-form" onSubmit={handleStartOrManual}>
            <div className="service-form-row">
              <div className="form-field">
                <label htmlFor="time-engagement">Engagement</label>
                <select
                  disabled={isSubmitting || engagements.length === 0}
                  id="time-engagement"
                  name="engagementId"
                  onChange={(event) =>
                    setSelectedEngagementId(event.currentTarget.value)
                  }
                  required
                  value={selectedEngagementId}
                >
                  {engagements.length === 0 ? (
                    <option value="">No engagements available</option>
                  ) : (
                    engagements.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.engagement_number} · {item.title} (
                        {item.client_name})
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="form-field">
                <label htmlFor="time-task">Task (optional)</label>
                <select
                  disabled={isSubmitting}
                  id="time-task"
                  name="taskId"
                >
                  <option value="">General engagement work</option>
                  {tasksForEngagement.map((task) => (
                    <option key={task.id} value={task.id}>
                      {task.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {mode === "manual" && (
              <div className="service-form-row">
                <div className="form-field">
                  <label htmlFor="time-date">Date</label>
                  <input
                    defaultValue={new Date().toISOString().slice(0, 10)}
                    disabled={isSubmitting}
                    id="time-date"
                    name="entryDate"
                    required
                    type="date"
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="time-hours">Hours worked</label>
                  <input
                    disabled={isSubmitting}
                    id="time-hours"
                    max={24}
                    min={0.05}
                    name="hours"
                    placeholder="e.g. 1.5"
                    required
                    step="0.05"
                    type="number"
                  />
                </div>
              </div>
            )}

            <div className="form-field">
              <label htmlFor="time-description">Work completed</label>
              <input
                disabled={isSubmitting}
                id="time-description"
                maxLength={500}
                minLength={2}
                name="description"
                placeholder="e.g. Prepared client financial model review"
                required
              />
            </div>

            <div className="settings-modules-header">
              <label className="module-toggle">
                <input
                  defaultChecked
                  disabled={isSubmitting}
                  name="isBillable"
                  type="checkbox"
                />
                <span>Billable time</span>
              </label>

              <button
                className="customer-primary-button"
                disabled={isSubmitting || engagements.length === 0}
                type="submit"
              >
                {isSubmitting
                  ? "Saving..."
                  : mode === "timer"
                    ? "Start timer"
                    : "Log hours"}
              </button>
            </div>
          </form>
        </article>
      )}

      {canViewAll && (hoursByProject.length > 0 || hoursByMember.length > 0) && (
        <div className="service-overview-grid">
          <article className="customers-card">
            <div className="customers-toolbar">
              <h2 className="team-section-title">Hours by engagement</h2>
            </div>
            <div className="team-table-wrap">
              <table className="team-table">
                <thead>
                  <tr>
                    <th>Engagement</th>
                    <th>Total time</th>
                    <th className="team-actions-col">Billable</th>
                  </tr>
                </thead>
                <tbody>
                  {hoursByProject.map((row) => (
                    <tr key={row.title}>
                      <td>
                        <strong>{row.title}</strong>
                      </td>
                      <td className="team-date-cell">
                        {formatHours(row.minutes)}
                      </td>
                      <td className="team-actions-col service-price-cell">
                        {currencyFormatter.format(row.billable)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>

          <article className="customers-card">
            <div className="customers-toolbar">
              <h2 className="team-section-title">Hours by team member</h2>
            </div>
            <div className="team-table-wrap">
              <table className="team-table">
                <thead>
                  <tr>
                    <th>Consultant</th>
                    <th>Total time</th>
                    <th className="team-actions-col">Billable</th>
                  </tr>
                </thead>
                <tbody>
                  {hoursByMember.map((row) => (
                    <tr key={row.name}>
                      <td>
                        <strong>{row.name}</strong>
                      </td>
                      <td className="team-date-cell">
                        {formatHours(row.minutes)}
                      </td>
                      <td className="team-actions-col service-price-cell">
                        {currencyFormatter.format(row.billable)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        </div>
      )}

      <article className="customers-card">
        <div className="customers-toolbar">
          <h2 className="team-section-title">
            Time logs ({completedEntries.length})
          </h2>
        </div>

        {completedEntries.length === 0 ? (
          <div className="service-empty-state">
            <h2>No time entries logged yet</h2>
            <p>
              Start a timer or enter hours manually to track consulting work.
            </p>
          </div>
        ) : (
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Engagement &amp; Task</th>
                  <th>Description</th>
                  {canViewAll && <th>Consultant</th>}
                  <th>Duration</th>
                  <th>Billing</th>
                  <th className="team-actions-col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {completedEntries.map((entry) => {
                  const engagement = engagementById.get(entry.engagement_id);
                  const task = entry.task_id
                    ? taskById.get(entry.task_id)
                    : null;
                  const canDelete =
                    canViewAll || entry.user_id === currentUserId;
                  const billableAmount = entry.is_billable
                    ? (entry.duration_minutes / 60) * Number(entry.hourly_rate)
                    : 0;

                  return (
                    <tr key={entry.id}>
                      <td className="team-date-cell">
                        {dateFormatter.format(
                          new Date(`${entry.entry_date.slice(0, 10)}T12:00:00Z`),
                        )}
                      </td>
                      <td>
                        <div className="service-name-cell">
                          <strong>{engagement?.title ?? "Engagement"}</strong>
                          {task && <small>{task.title}</small>}
                        </div>
                      </td>
                      <td className="team-email-cell">{entry.description}</td>
                      {canViewAll && (
                        <td className="team-email-cell">
                          {staffById.get(entry.user_id) ?? "Consultant"}
                        </td>
                      )}
                      <td className="team-date-cell">
                        {formatHours(entry.duration_minutes)}
                      </td>
                      <td>
                        {entry.is_billable ? (
                          <span className="settings-role-pill role-owner">
                            {Number(entry.hourly_rate) > 0
                              ? currencyFormatter.format(billableAmount)
                              : "Billable"}
                          </span>
                        ) : (
                          <span className="settings-role-pill">Non-billable</span>
                        )}
                      </td>
                      <td className="team-actions-col">
                        {canDelete && (
                          <button
                            className="customer-secondary-button team-remove-button"
                            onClick={() => void handleDelete(entry.id)}
                            type="button"
                          >
                            Delete
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </article>
    </section>
  );
}
