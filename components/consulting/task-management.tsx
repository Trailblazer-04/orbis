"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import {
  addTaskCommentAction,
  deleteEngagementTaskAction,
  saveEngagementTaskAction,
  updateAssignedTaskStatusAction,
} from "@/app/dashboard/tasks/actions";
import type {
  EngagementStatus,
  EngagementTask,
  TaskActionResult,
  TaskComment,
  TaskPriority,
  TaskStatus,
} from "@/lib/validations/consulting";

type EngagementOption = {
  id: string;
  engagement_number: string;
  title: string;
  client_name: string;
  status: EngagementStatus;
};

type StaffOption = { userId: string; name: string };

type TaskDialog =
  | { mode: "create" }
  | { mode: "edit"; task: EngagementTask }
  | { mode: "delete"; task: EngagementTask }
  | { mode: "notes"; task: EngagementTask }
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

export function TaskManagement({
  tasks: initialTasks,
  comments: initialComments,
  engagements,
  staff,
  currentUserId,
  canManage,
  loadError,
}: {
  tasks: EngagementTask[];
  comments: TaskComment[];
  engagements: EngagementOption[];
  staff: StaffOption[];
  currentUserId: string;
  canManage: boolean;
  loadError: string | null;
}) {
  const router = useRouter();
  const [tasks, setTasks] = useState<EngagementTask[]>(initialTasks);
  const [comments, setComments] = useState<TaskComment[]>(initialComments);
  const [statusFilter, setStatusFilter] = useState<"all" | "my" | TaskStatus>(
    canManage ? "all" : "my",
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [dialog, setDialog] = useState<TaskDialog>(null);
  const [pendingStatusTaskId, setPendingStatusTaskId] = useState<string | null>(
    null,
  );
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const engagementById = useMemo(
    () => new Map(engagements.map((item) => [item.id, item])),
    [engagements],
  );
  const staffById = useMemo(
    () => new Map(staff.map((member) => [member.userId, member.name])),
    [staff],
  );

  const commentsByTask = useMemo(() => {
    const map = new Map<string, TaskComment[]>();
    for (const comment of comments) {
      const list = map.get(comment.task_id) ?? [];
      list.push(comment);
      map.set(comment.task_id, list);
    }
    return map;
  }, [comments]);

  const filteredTasks = useMemo(() => {
    const normalized = searchQuery.trim().toLowerCase();
    return tasks.filter((task) => {
      if (statusFilter === "my") {
        if (task.assigned_to !== currentUserId) return false;
      } else if (statusFilter !== "all" && task.status !== statusFilter) {
        return false;
      }
      if (!normalized) return true;
      const engagement = engagementById.get(task.engagement_id);
      const assignee = task.assigned_to
        ? staffById.get(task.assigned_to) ?? ""
        : "";
      return (
        task.title.toLowerCase().includes(normalized) ||
        (engagement?.title ?? "").toLowerCase().includes(normalized) ||
        (engagement?.client_name ?? "").toLowerCase().includes(normalized) ||
        assignee.toLowerCase().includes(normalized)
      );
    });
  }, [tasks, statusFilter, searchQuery, engagementById, staffById, currentUserId]);

  const todoCount = tasks.filter((item) => item.status === "todo").length;
  const inProgressCount = tasks.filter(
    (item) => item.status === "in_progress",
  ).length;
  const reviewCount = tasks.filter((item) => item.status === "review").length;
  const overdueCount = tasks.filter(
    (item) => item.status !== "done" && item.due_date && item.due_date < today,
  ).length;

  function handleSaved(saved: EngagementTask) {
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

  async function handleQuickStatusChange(taskId: string, nextStatus: string) {
    setPendingStatusTaskId(taskId);
    setStatusFeedback(null);

    try {
      const response = await updateAssignedTaskStatusAction(taskId, nextStatus);
      if (!response.success) {
        setStatusFeedback(response.message ?? "Could not update task status.");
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
      setPendingStatusTaskId(null);
    }
  }

  return (
    <section className="settings-page">
      <header className="service-page-header">
        <div>
          <p className="overview-eyebrow">CONSULTING WORKFLOW</p>
          <h1>Deliverables &amp; Tasks</h1>
          <p className="service-page-subtitle">
            Break client engagements into deliverables, assign consultants, and
            track completion against deadlines.
          </p>
        </div>
        {canManage && (
          <button
            className="customer-primary-button"
            disabled={engagements.length === 0}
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
      {statusFeedback && (
        <p className="customer-page-error" role="alert">
          {statusFeedback}
        </p>
      )}

      {canManage && engagements.length === 0 && (
        <div className="overview-first-data" role="status">
          <strong>Create an engagement before adding tasks.</strong>
          <p>
            Tasks belong to client engagements so your team can track delivery
            progress.
          </p>
          <div>
            <Link href="/dashboard/engagements">Create engagement</Link>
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
              aria-label="Search tasks"
              onChange={(event) => setSearchQuery(event.currentTarget.value)}
              placeholder="Search task, engagement, or assignee..."
              type="search"
              value={searchQuery}
            />
          </label>
        </div>

        {filteredTasks.length === 0 ? (
          <div className="service-empty-state">
            <h2>
              {tasks.length === 0
                ? "No deliverables added yet"
                : "No tasks match your filters"}
            </h2>
            <p>
              {tasks.length === 0
                ? "Add deliverables and assign them to consultants to track progress across engagements."
                : "Try switching status tabs or clearing your search."}
            </p>
          </div>
        ) : (
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Deliverable</th>
                  <th>Engagement</th>
                  <th>Assigned to</th>
                  <th>Priority</th>
                  <th>Due date</th>
                  <th>Status</th>
                  <th className="team-actions-col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredTasks.map((task) => {
                  const engagement = engagementById.get(task.engagement_id);
                  const assignee = task.assigned_to
                    ? staffById.get(task.assigned_to) ?? "Consultant"
                    : "Unassigned";
                  const isAssignedToMe = task.assigned_to === currentUserId;
                  const canUpdateTask = canManage || isAssignedToMe;
                  const taskComments = commentsByTask.get(task.id) ?? [];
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
                          <strong>
                            {engagement?.title ?? "Engagement"}
                          </strong>
                          <small>{engagement?.client_name ?? ""}</small>
                        </div>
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
                        {canUpdateTask ? (
                          <select
                            aria-label={`Status for ${task.title}`}
                            className="team-role-select"
                            disabled={pendingStatusTaskId === task.id}
                            onChange={(event) =>
                              void handleQuickStatusChange(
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
                      <td className="team-actions-col team-invite-actions">
                        <button
                          className="settings-copy-button"
                          onClick={() => setDialog({ mode: "notes", task })}
                          type="button"
                        >
                          Notes ({taskComments.length})
                        </button>
                        {canManage && (
                          <>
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
                          </>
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

      {dialog && dialog.mode === "notes" && (
        <TaskNotesModal
          canComment={
            canManage || dialog.task.assigned_to === currentUserId
          }
          comments={commentsByTask.get(dialog.task.id) ?? []}
          onClose={() => setDialog(null)}
          onCommentAdded={(newComment) =>
            setComments((current) => [...current, newComment])
          }
          staffById={staffById}
          task={dialog.task}
        />
      )}

      {dialog && dialog.mode !== "notes" && (
        <TaskDialogModal
          dialog={dialog}
          engagements={engagements}
          onClose={() => setDialog(null)}
          onDeleted={handleDeleted}
          onSaved={handleSaved}
          staff={staff}
        />
      )}
    </section>
  );
}

function TaskDialogModal({
  dialog,
  engagements,
  staff,
  onClose,
  onSaved,
  onDeleted,
}: {
  dialog: Exclude<TaskDialog, null>;
  engagements: EngagementOption[];
  staff: StaffOption[];
  onClose: () => void;
  onSaved: (task: EngagementTask) => void;
  onDeleted: (taskId: string) => void;
}) {
  const isEditing = dialog.mode === "edit";
  const isDeleting = dialog.mode === "delete";
  const existing = "task" in dialog ? dialog.task : null;

  const [isSubmitting, setIsSubmitting] = useState(false);
  const submissionInProgress = useRef(false);
  const [result, setResult] = useState<TaskActionResult | null>(null);
  const [deleteError, setDeleteError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submissionInProgress.current) return;

    submissionInProgress.current = true;
    setIsSubmitting(true);
    setResult(null);

    try {
      const formData = new FormData(event.currentTarget);
      const response = await saveEngagementTaskAction(
        isEditing && existing ? existing.id : null,
        formData,
      );
      setResult(response);
      if (response.success && response.task) {
        onSaved(response.task);
      }
    } catch (error) {
      setResult({
        success: false,
        message:
          error instanceof Error ? error.message : "We couldn't save this task.",
      });
    } finally {
      submissionInProgress.current = false;
      setIsSubmitting(false);
    }
  }

  async function handleDelete() {
    if (!existing || submissionInProgress.current) return;

    submissionInProgress.current = true;
    setIsSubmitting(true);
    setDeleteError("");

    try {
      const response = await deleteEngagementTaskAction(existing.id);
      if (!response.success) {
        setDeleteError(response.message ?? "We couldn't delete this task.");
        return;
      }
      onDeleted(existing.id);
    } catch (error) {
      setDeleteError(
        error instanceof Error ? error.message : "We couldn't delete this task.",
      );
    } finally {
      submissionInProgress.current = false;
      setIsSubmitting(false);
    }
  }

  const fieldErrors =
    result && !result.success ? result.fieldErrors : undefined;

  return (
    <div
      className="customer-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) onClose();
      }}
    >
      <section
        aria-labelledby="task-dialog-title"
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
                  ? "EDIT DELIVERABLE"
                  : "NEW DELIVERABLE"}
            </p>
            <h2 id="task-dialog-title">
              {isDeleting
                ? "Delete task?"
                : isEditing
                  ? existing?.title
                  : "Add task"}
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
              Permanently delete deliverable <strong>{existing.title}</strong>?
            </p>
            {deleteError && (
              <p className="customer-page-error" role="alert">
                {deleteError}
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
              <label htmlFor="task-engagement">Engagement</label>
              <select
                defaultValue={existing?.engagement_id ?? engagements[0]?.id ?? ""}
                disabled={isSubmitting}
                id="task-engagement"
                name="engagementId"
                required
              >
                <option value="">Select an engagement</option>
                {engagements.map((engagement) => (
                  <option key={engagement.id} value={engagement.id}>
                    {engagement.engagement_number} · {engagement.title} (
                    {engagement.client_name})
                  </option>
                ))}
              </select>
              {fieldErrors?.engagementId && (
                <span className="field-error">{fieldErrors.engagementId}</span>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="task-title">Deliverable title</label>
              <input
                defaultValue={existing?.title ?? ""}
                disabled={isSubmitting}
                id="task-title"
                maxLength={160}
                minLength={2}
                name="title"
                placeholder="e.g. Stakeholder interviews summary"
                required
              />
              {fieldErrors?.title && (
                <span className="field-error">{fieldErrors.title}</span>
              )}
            </div>

            <div className="service-form-row">
              <div className="form-field">
                <label htmlFor="task-assignee">Assigned to</label>
                <select
                  defaultValue={existing?.assigned_to ?? ""}
                  disabled={isSubmitting}
                  id="task-assignee"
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

              <div className="form-field">
                <label htmlFor="task-due">Due date</label>
                <input
                  defaultValue={existing?.due_date ?? ""}
                  disabled={isSubmitting}
                  id="task-due"
                  name="dueDate"
                  type="date"
                />
              </div>
            </div>

            <div className="service-form-row">
              <div className="form-field">
                <label htmlFor="task-priority">Priority</label>
                <select
                  defaultValue={existing?.priority ?? "medium"}
                  disabled={isSubmitting}
                  id="task-priority"
                  name="priority"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>

              <div className="form-field">
                <label htmlFor="task-status">Status</label>
                <select
                  defaultValue={existing?.status ?? "todo"}
                  disabled={isSubmitting}
                  id="task-status"
                  name="status"
                >
                  <option value="todo">To do</option>
                  <option value="in_progress">In progress</option>
                  <option value="review">In review</option>
                  <option value="done">Done</option>
                </select>
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="task-description">Notes</label>
              <textarea
                defaultValue={existing?.description ?? ""}
                disabled={isSubmitting}
                id="task-description"
                maxLength={1000}
                name="description"
                placeholder="Deliverable acceptance criteria or context..."
                rows={2}
              />
            </div>

            {result && !result.success && result.message && (
              <p className="customer-page-error" role="alert">
                {result.message}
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

function TaskNotesModal({
  task,
  comments,
  staffById,
  canComment,
  onClose,
  onCommentAdded,
}: {
  task: EngagementTask;
  comments: TaskComment[];
  staffById: Map<string, string>;
  canComment: boolean;
  onClose: () => void;
  onCommentAdded: (comment: TaskComment) => void;
}) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canComment || isSubmitting) return;
    setIsSubmitting(true);
    setError("");

    try {
      const response = await addTaskCommentAction(task.id, body);
      if (!response.success) {
        setError(response.message);
        return;
      }
      onCommentAdded(response.comment);
      setBody("");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not add progress note.",
      );
    } finally {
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
        aria-labelledby="task-notes-title"
        aria-modal="true"
        className="customer-dialog"
        role="dialog"
      >
        <div className="customer-dialog-heading">
          <div>
            <p className="overview-eyebrow">PROGRESS NOTES</p>
            <h2 id="task-notes-title">{task.title}</h2>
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

        <div className="settings-form">
          {comments.length === 0 ? (
            <p className="settings-muted-note">
              No progress notes added yet.
            </p>
          ) : (
            <ul className="customer-appointment-list">
              {comments.map((comment) => (
                <li className="task-comment-item" key={comment.id}>
                  <div className="task-comment-meta">
                    <strong>
                      {staffById.get(comment.author_id) ?? "Team member"}
                    </strong>
                    <small>{formatDate(comment.created_at)}</small>
                  </div>
                  <p>{comment.body}</p>
                </li>
              ))}
            </ul>
          )}

          {canComment ? (
            <form className="settings-form" onSubmit={handleSubmit}>
              <div className="form-field">
                <label htmlFor="task-comment-body">Add progress note</label>
                <textarea
                  disabled={isSubmitting}
                  id="task-comment-body"
                  maxLength={1000}
                  onChange={(event) => setBody(event.currentTarget.value)}
                  placeholder="Share an update, blocker, or deliverable link..."
                  required
                  rows={2}
                  value={body}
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
                  Close
                </button>
                <button
                  className="customer-primary-button"
                  disabled={isSubmitting || !body.trim()}
                  type="submit"
                >
                  {isSubmitting ? "Posting..." : "Post note"}
                </button>
              </div>
            </form>
          ) : (
            <div className="customer-dialog-actions">
              <button
                className="customer-secondary-button"
                onClick={onClose}
                type="button"
              >
                Close
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
