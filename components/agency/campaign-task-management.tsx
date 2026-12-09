"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import {
  deleteCampaignTaskAction,
  saveCampaignTaskAction,
  updateCampaignTaskStatusAction,
} from "@/app/dashboard/campaign-tasks/actions";
import {
  AGENCY_CHANNELS,
  type CampaignStatus,
  type CampaignTask,
} from "@/lib/validations/agency";
import type { TaskPriority, TaskStatus } from "@/lib/validations/consulting";

type CampaignOption = {
  id: string;
  campaign_number: string;
  name: string;
  client_name: string;
  status: CampaignStatus;
};

type StaffOption = { userId: string; name: string };

type TaskDialog =
  | { mode: "create" }
  | { mode: "edit"; task: CampaignTask }
  | { mode: "delete"; task: CampaignTask }
  | null;

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const statusLabels: Record<TaskStatus, string> = {
  todo: "To do",
  in_progress: "In progress",
  review: "In review",
  done: "Done",
};

const priorityLabels: Record<TaskPriority, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
};

function formatDate(value: string) {
  return dateFormatter.format(new Date(`${value.slice(0, 10)}T12:00:00Z`));
}

export function CampaignTaskManagement({
  tasks: initialTasks,
  campaigns,
  staff,
  currentUserId,
  canManage,
  initialCampaignId,
  loadError,
}: {
  tasks: CampaignTask[];
  campaigns: CampaignOption[];
  staff: StaffOption[];
  currentUserId: string;
  canManage: boolean;
  initialCampaignId: string;
  loadError: string | null;
}) {
  const router = useRouter();
  const [tasks, setTasks] = useState<CampaignTask[]>(initialTasks);
  const [statusFilter, setStatusFilter] = useState<"all" | "my" | TaskStatus>(
    canManage ? "all" : "my",
  );
  const [campaignFilter, setCampaignFilter] = useState(initialCampaignId);
  const [searchQuery, setSearchQuery] = useState("");
  const [dialog, setDialog] = useState<TaskDialog>(null);
  const [pendingStatusId, setPendingStatusId] = useState<string | null>(null);
  const [statusError, setStatusError] = useState("");

  const today = new Date().toISOString().slice(0, 10);
  const campaignById = useMemo(
    () => new Map(campaigns.map((item) => [item.id, item])),
    [campaigns],
  );
  const staffById = useMemo(
    () => new Map(staff.map((member) => [member.userId, member.name])),
    [staff],
  );

  const filteredTasks = useMemo(() => {
    const normalized = searchQuery.trim().toLowerCase();
    return tasks.filter((task) => {
      if (campaignFilter && task.campaign_id !== campaignFilter) return false;
      if (statusFilter === "my") {
        if (task.assigned_to !== currentUserId) return false;
      } else if (statusFilter !== "all" && task.status !== statusFilter) {
        return false;
      }

      if (!normalized) return true;
      const campaign = campaignById.get(task.campaign_id);
      const assignee = task.assigned_to
        ? staffById.get(task.assigned_to) ?? ""
        : "";
      return (
        task.title.toLowerCase().includes(normalized) ||
        (campaign?.name ?? "").toLowerCase().includes(normalized) ||
        (campaign?.client_name ?? "").toLowerCase().includes(normalized) ||
        (task.channel ?? "").toLowerCase().includes(normalized) ||
        assignee.toLowerCase().includes(normalized)
      );
    });
  }, [
    tasks,
    campaignFilter,
    statusFilter,
    searchQuery,
    campaignById,
    staffById,
    currentUserId,
  ]);

  const todoCount = tasks.filter((item) => item.status === "todo").length;
  const inProgressCount = tasks.filter(
    (item) => item.status === "in_progress",
  ).length;
  const reviewCount = tasks.filter((item) => item.status === "review").length;
  const overdueCount = tasks.filter(
    (item) => item.status !== "done" && item.due_date && item.due_date < today,
  ).length;

  function handleSaved(saved: CampaignTask) {
    setTasks((current) => {
      const exists = current.some((item) => item.id === saved.id);
      return exists
        ? current.map((item) => (item.id === saved.id ? saved : item))
        : [saved, ...current];
    });
    setDialog(null);
    router.refresh();
  }

  function handleDeleted(taskId: string) {
    setTasks((current) => current.filter((item) => item.id !== taskId));
    setDialog(null);
    router.refresh();
  }

  async function handleQuickStatus(taskId: string, nextStatus: string) {
    setPendingStatusId(taskId);
    setStatusError("");

    try {
      const response = await updateCampaignTaskStatusAction(taskId, nextStatus);
      if (!response.success) {
        setStatusError(response.message);
        return;
      }
      if (response.task) {
        setTasks((current) =>
          current.map((item) =>
            item.id === response.task!.id ? response.task! : item,
          ),
        );
      }
      router.refresh();
    } finally {
      setPendingStatusId(null);
    }
  }

  return (
    <section className="settings-page">
      <header className="service-page-header">
        <div>
          <p className="overview-eyebrow">AGENCY EXECUTION</p>
          <h1>Campaign Tasks</h1>
          <p className="service-page-subtitle">
            Assign creative, social, and marketing tasks to your team and track
            execution through completion.
          </p>
        </div>
        {canManage && (
          <button
            className="customer-primary-button"
            disabled={campaigns.length === 0}
            onClick={() => setDialog({ mode: "create" })}
            type="button"
          >
            <span>+</span>
            Add task
          </button>
        )}
      </header>

      {loadError && (
        <p className="customer-page-error" role="alert">
          {loadError}
        </p>
      )}
      {statusError && (
        <p className="customer-page-error" role="alert">
          {statusError}
        </p>
      )}

      {canManage && campaigns.length === 0 && (
        <div className="overview-first-data" role="status">
          <strong>Create a campaign before adding tasks.</strong>
          <p>
            Campaign tasks connect directly to client campaigns in Orbis.
          </p>
          <div>
            <Link href="/dashboard/campaigns">Create campaign</Link>
          </div>
        </div>
      )}

      <div className="service-summary-strip">
        <article className="settings-stat-box">
          <dt>To do</dt>
          <dd>{todoCount}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>In progress</dt>
          <dd>{inProgressCount}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>In review</dt>
          <dd>{reviewCount}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>Overdue</dt>
          <dd>{overdueCount}</dd>
        </article>
      </div>

      <article className="customers-card">
        <div className="customers-toolbar appointment-toolbar">
          <div className="appointment-filter-tabs" role="tablist">
            {(
              [
                ["my", "My assigned"],
                ["all", "All tasks"],
                ["todo", "To do"],
                ["in_progress", "In progress"],
                ["review", "In review"],
                ["done", "Done"],
              ] as const
            ).map(([key, label]) => (
              <button
                aria-selected={statusFilter === key}
                className={`appointment-tab${statusFilter === key ? " is-active" : ""}`}
                key={key}
                onClick={() => setStatusFilter(key)}
                role="tab"
                type="button"
              >
                {label}
              </button>
            ))}
          </div>

          <div className="agency-task-filters">
            <select
              aria-label="Filter by campaign"
              className="team-role-select"
              onChange={(event) => setCampaignFilter(event.currentTarget.value)}
              value={campaignFilter}
            >
              <option value="">All campaigns</option>
              {campaigns.map((campaign) => (
                <option key={campaign.id} value={campaign.id}>
                  {campaign.name}
                </option>
              ))}
            </select>

            <label className="customer-search">
              <svg
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                viewBox="0 0 24 24"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input
                aria-label="Search campaign tasks"
                onChange={(event) => setSearchQuery(event.currentTarget.value)}
                placeholder="Search task, campaign, or assignee..."
                type="search"
                value={searchQuery}
              />
            </label>
          </div>
        </div>

        {filteredTasks.length === 0 ? (
          <div className="service-empty-state">
            <h2>
              {tasks.length === 0
                ? "No campaign tasks added yet"
                : "No tasks match your filters"}
            </h2>
            <p>
              {tasks.length === 0
                ? "Break campaigns into tasks and assign them to team members."
                : "Try switching status tabs or clearing your filters."}
            </p>
          </div>
        ) : (
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Task</th>
                  <th>Campaign &amp; Client</th>
                  <th>Channel</th>
                  <th>Assigned to</th>
                  <th>Priority</th>
                  <th>Due date</th>
                  <th>Status</th>
                  {canManage && <th className="team-actions-col">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filteredTasks.map((task) => {
                  const campaign = campaignById.get(task.campaign_id);
                  const assignee = task.assigned_to
                    ? staffById.get(task.assigned_to) ?? "Team member"
                    : "Unassigned";
                  const canUpdateStatus =
                    canManage || task.assigned_to === currentUserId;
                  const isOverdue =
                    task.status !== "done" &&
                    Boolean(task.due_date) &&
                    task.due_date! < today;

                  return (
                    <tr key={task.id}>
                      <td>
                        <div className="service-name-cell">
                          <strong>{task.title}</strong>
                          {task.description && <small>{task.description}</small>}
                        </div>
                      </td>
                      <td>
                        <div className="service-name-cell">
                          <strong>{campaign?.name ?? "Campaign"}</strong>
                          <small>{campaign?.client_name ?? ""}</small>
                        </div>
                      </td>
                      <td className="team-email-cell">
                        {task.channel || <span className="muted-value">—</span>}
                      </td>
                      <td className="team-email-cell">{assignee}</td>
                      <td>
                        <span
                          className={`consulting-priority-pill priority-${task.priority}`}
                        >
                          {priorityLabels[task.priority]}
                        </span>
                      </td>
                      <td className="team-date-cell">
                        <span className={isOverdue ? "consulting-overdue-text" : ""}>
                          {task.due_date ? formatDate(task.due_date) : "No due date"}
                        </span>
                      </td>
                      <td>
                        {canUpdateStatus ? (
                          <select
                            aria-label={`Status for ${task.title}`}
                            className="team-role-select"
                            disabled={pendingStatusId === task.id}
                            onChange={(event) =>
                              void handleQuickStatus(
                                task.id,
                                event.currentTarget.value,
                              )
                            }
                            value={task.status}
                          >
                            <option value="todo">To do</option>
                            <option value="in_progress">In progress</option>
                            <option value="review">In review</option>
                            <option value="done">Done</option>
                          </select>
                        ) : (
                          <span
                            className={`consulting-task-pill status-${task.status}`}
                          >
                            {statusLabels[task.status]}
                          </span>
                        )}
                      </td>
                      {canManage && (
                        <td className="team-actions-col team-invite-actions">
                          <button
                            className="settings-copy-button"
                            onClick={() => setDialog({ mode: "edit", task })}
                            type="button"
                          >
                            Edit
                          </button>
                          <button
                            className="customer-secondary-button team-remove-button"
                            onClick={() => setDialog({ mode: "delete", task })}
                            type="button"
                          >
                            Delete
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </article>

      {dialog && (
        <CampaignTaskDialogModal
          campaigns={campaigns}
          defaultCampaignId={campaignFilter}
          dialog={dialog}
          onClose={() => setDialog(null)}
          onDeleted={handleDeleted}
          onSaved={handleSaved}
          staff={staff}
        />
      )}
    </section>
  );
}

function CampaignTaskDialogModal({
  dialog,
  campaigns,
  staff,
  defaultCampaignId,
  onClose,
  onSaved,
  onDeleted,
}: {
  dialog: Exclude<TaskDialog, null>;
  campaigns: CampaignOption[];
  staff: StaffOption[];
  defaultCampaignId: string;
  onClose: () => void;
  onSaved: (task: CampaignTask) => void;
  onDeleted: (taskId: string) => void;
}) {
  const isEditing = dialog.mode === "edit";
  const isDeleting = dialog.mode === "delete";
  const existing = "task" in dialog ? dialog.task : null;

  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitLock = useRef(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitLock.current) return;

    submitLock.current = true;
    setIsSubmitting(true);
    setError("");

    try {
      const formData = new FormData(event.currentTarget);
      const response = await saveCampaignTaskAction(
        isEditing && existing ? existing.id : null,
        formData,
      );
      if (!response.success) {
        setError(response.message);
        return;
      }
      if (response.task) {
        onSaved(response.task);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save task.");
    } finally {
      submitLock.current = false;
      setIsSubmitting(false);
    }
  }

  async function handleDelete() {
    if (!existing || submitLock.current) return;
    submitLock.current = true;
    setIsSubmitting(true);
    setError("");

    try {
      const response = await deleteCampaignTaskAction(existing.id);
      if (!response.success) {
        setError(response.message);
        return;
      }
      onDeleted(existing.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete task.");
    } finally {
      submitLock.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <div
      className="customer-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) onClose();
      }}
    >
      <section
        aria-labelledby="campaign-task-dialog-title"
        aria-modal="true"
        className="customer-dialog"
        role="dialog"
      >
        <div className="customer-dialog-heading">
          <div>
            <p className="overview-eyebrow">
              {isDeleting
                ? "REMOVE TASK"
                : isEditing
                  ? "EDIT CAMPAIGN TASK"
                  : "NEW CAMPAIGN TASK"}
            </p>
            <h2 id="campaign-task-dialog-title">
              {isDeleting
                ? "Delete task?"
                : isEditing
                  ? existing?.title
                  : "Add campaign task"}
            </h2>
          </div>
          <button
            aria-label="Close dialog"
            className="customer-dialog-close"
            disabled={isSubmitting}
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </div>

        {isDeleting && existing ? (
          <div className="customer-delete-content">
            <p>
              Permanently delete <strong>{existing.title}</strong>?
            </p>
            {error && (
              <p className="customer-page-error" role="alert">
                {error}
              </p>
            )}
            <div className="customer-dialog-actions">
              <button
                className="customer-secondary-button"
                disabled={isSubmitting}
                onClick={onClose}
                type="button"
              >
                Cancel
              </button>
              <button
                className="customer-danger-button"
                disabled={isSubmitting}
                onClick={handleDelete}
                type="button"
              >
                {isSubmitting ? "Deleting..." : "Delete task"}
              </button>
            </div>
          </div>
        ) : (
          <form className="settings-form" onSubmit={handleSubmit}>
            <div className="form-field">
              <label htmlFor="ct-campaign">Campaign</label>
              <select
                defaultValue={
                  existing?.campaign_id ||
                  defaultCampaignId ||
                  campaigns[0]?.id ||
                  ""
                }
                disabled={isSubmitting}
                id="ct-campaign"
                name="campaignId"
                required
              >
                {campaigns.map((campaign) => (
                  <option key={campaign.id} value={campaign.id}>
                    {campaign.campaign_number} · {campaign.name} (
                    {campaign.client_name})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="ct-title">Task title</label>
              <input
                defaultValue={existing?.title ?? ""}
                disabled={isSubmitting}
                id="ct-title"
                maxLength={160}
                minLength={2}
                name="title"
                placeholder="e.g. Design Instagram carousel assets"
                required
              />
            </div>

            <div className="service-form-row">
              <div className="form-field">
                <label htmlFor="ct-channel">Channel (optional)</label>
                <select
                  defaultValue={existing?.channel ?? ""}
                  disabled={isSubmitting}
                  id="ct-channel"
                  name="channel"
                >
                  <option value="">General</option>
                  {AGENCY_CHANNELS.map((channel) => (
                    <option key={channel} value={channel}>
                      {channel}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label htmlFor="ct-assignee">Assign to</label>
                <select
                  defaultValue={existing?.assigned_to ?? ""}
                  disabled={isSubmitting}
                  id="ct-assignee"
                  name="assignedTo"
                >
                  <option value="">Unassigned</option>
                  {staff.map((member) => (
                    <option key={member.userId} value={member.userId}>
                      {member.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="service-form-row">
              <div className="form-field">
                <label htmlFor="ct-priority">Priority</label>
                <select
                  defaultValue={existing?.priority ?? "medium"}
                  disabled={isSubmitting}
                  id="ct-priority"
                  name="priority"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>

              <div className="form-field">
                <label htmlFor="ct-status">Status</label>
                <select
                  defaultValue={existing?.status ?? "todo"}
                  disabled={isSubmitting}
                  id="ct-status"
                  name="status"
                >
                  <option value="todo">To do</option>
                  <option value="in_progress">In progress</option>
                  <option value="review">In review</option>
                  <option value="done">Done</option>
                </select>
              </div>

              <div className="form-field">
                <label htmlFor="ct-due">Due date</label>
                <input
                  defaultValue={existing?.due_date ?? ""}
                  disabled={isSubmitting}
                  id="ct-due"
                  name="dueDate"
                  type="date"
                />
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="ct-desc">Brief / notes</label>
              <textarea
                defaultValue={existing?.description ?? ""}
                disabled={isSubmitting}
                id="ct-desc"
                maxLength={1000}
                name="description"
                placeholder="Creative requirements or deliverable notes..."
                rows={2}
              />
            </div>

            {error && (
              <p className="customer-page-error" role="alert">
                {error}
              </p>
            )}

            <div className="customer-dialog-actions">
              <button
                className="customer-secondary-button"
                disabled={isSubmitting}
                onClick={onClose}
                type="button"
              >
                Cancel
              </button>
              <button
                className="customer-primary-button"
                disabled={isSubmitting}
                type="submit"
              >
                {isSubmitting
                  ? "Saving..."
                  : isEditing
                    ? "Save changes"
                    : "Add task"}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
