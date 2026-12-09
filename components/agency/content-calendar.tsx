"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import {
  deleteContentPostAction,
  saveContentPostAction,
  updateContentPostStatusAction,
} from "@/app/dashboard/content-calendar/actions";
import {
  AGENCY_CHANNELS,
  type ContentPost,
  type ContentStatus,
} from "@/lib/validations/agency";

type ClientOption = { id: string; label: string };
type CampaignOption = {
  id: string;
  customer_id: string;
  campaign_number: string;
  name: string;
};
type DeliverableOption = {
  id: string;
  customer_id: string;
  campaign_id: string | null;
  title: string;
};
type TaskOption = { id: string; campaign_id: string; title: string };
type StaffOption = { userId: string; name: string };

type PostDialog =
  | { mode: "create"; defaultDate?: string }
  | { mode: "edit"; post: ContentPost }
  | { mode: "delete"; post: ContentPost }
  | null;

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const monthFormatter = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

const statusLabels: Record<ContentStatus, string> = {
  planned: "Planned",
  in_progress: "In progress",
  ready_for_review: "Ready for review",
  approved: "Approved",
  scheduled: "Scheduled",
  published: "Published",
};

function formatDate(value: string) {
  return dateFormatter.format(new Date(`${value.slice(0, 10)}T12:00:00Z`));
}

function getMonthGrid(year: number, monthIndex: number) {
  const firstDay = new Date(Date.UTC(year, monthIndex, 1));
  const startOffset = firstDay.getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const cells: (string | null)[] = [];

  for (let i = 0; i < startOffset; i += 1) {
    cells.push(null);
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    const mm = String(monthIndex + 1).padStart(2, "0");
    const dd = String(day).padStart(2, "0");
    cells.push(`${year}-${mm}-${dd}`);
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  return cells;
}

export function ContentCalendar({
  posts: initialPosts,
  clients,
  campaigns,
  deliverables,
  tasks,
  staff,
  currentUserId,
  canManage,
  loadError,
}: {
  posts: ContentPost[];
  clients: ClientOption[];
  campaigns: CampaignOption[];
  deliverables: DeliverableOption[];
  tasks: TaskOption[];
  staff: StaffOption[];
  currentUserId: string;
  canManage: boolean;
  loadError: string | null;
}) {
  const router = useRouter();
  const now = new Date();
  const [posts, setPosts] = useState<ContentPost[]>(initialPosts);
  const [viewMode, setViewMode] = useState<"calendar" | "list">("calendar");
  const [monthCursor, setMonthCursor] = useState({
    year: now.getUTCFullYear(),
    month: now.getUTCMonth(),
  });
  const [statusFilter, setStatusFilter] = useState<"all" | ContentStatus>("all");
  const [clientFilter, setClientFilter] = useState("");
  const [dialog, setDialog] = useState<PostDialog>(null);
  const [statusError, setStatusError] = useState("");
  const [pendingStatusId, setPendingStatusId] = useState<string | null>(null);

  const clientById = useMemo(
    () => new Map(clients.map((item) => [item.id, item.label])),
    [clients],
  );
  const campaignById = useMemo(
    () => new Map(campaigns.map((item) => [item.id, item])),
    [campaigns],
  );
  const staffById = useMemo(
    () => new Map(staff.map((item) => [item.userId, item.name])),
    [staff],
  );

  const filteredPosts = useMemo(() => {
    return posts.filter((post) => {
      if (statusFilter !== "all" && post.status !== statusFilter) return false;
      if (clientFilter && post.customer_id !== clientFilter) return false;
      return true;
    });
  }, [posts, statusFilter, clientFilter]);

  const postsByDate = useMemo(() => {
    const map = new Map<string, ContentPost[]>();
    for (const post of filteredPosts) {
      const key = post.publish_date.slice(0, 10);
      const list = map.get(key) ?? [];
      list.push(post);
      map.set(key, list);
    }
    return map;
  }, [filteredPosts]);

  const gridCells = useMemo(
    () => getMonthGrid(monthCursor.year, monthCursor.month),
    [monthCursor],
  );

  const plannedCount = posts.filter((p) => p.status === "planned").length;
  const inReviewCount = posts.filter(
    (p) => p.status === "in_progress" || p.status === "ready_for_review",
  ).length;
  const scheduledCount = posts.filter(
    (p) => p.status === "approved" || p.status === "scheduled",
  ).length;
  const publishedCount = posts.filter((p) => p.status === "published").length;

  function shiftMonth(delta: number) {
    setMonthCursor((current) => {
      const date = new Date(Date.UTC(current.year, current.month + delta, 1));
      return { year: date.getUTCFullYear(), month: date.getUTCMonth() };
    });
  }

  function handleSaved(saved: ContentPost) {
    setPosts((current) => {
      const exists = current.some((item) => item.id === saved.id);
      return exists
        ? current.map((item) => (item.id === saved.id ? saved : item))
        : [...current, saved];
    });
    setDialog(null);
    router.refresh();
  }

  function handleDeleted(postId: string) {
    setPosts((current) => current.filter((item) => item.id !== postId));
    setDialog(null);
    router.refresh();
  }

  async function handleQuickStatus(postId: string, nextStatus: string) {
    setPendingStatusId(postId);
    setStatusError("");
    try {
      const response = await updateContentPostStatusAction(postId, nextStatus);
      if (!response.success) {
        setStatusError(response.message);
        return;
      }
      if (response.post) {
        setPosts((current) =>
          current.map((item) =>
            item.id === response.post!.id ? response.post! : item,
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
          <p className="overview-eyebrow">CONTENT PLANNING</p>
          <h1>Content Calendar</h1>
          <p className="service-page-subtitle">
            Schedule client posts across channels, link deliverables and tasks,
            and track publishing status.
          </p>
        </div>
        {canManage && (
          <button
            className="customer-primary-button"
            disabled={clients.length === 0}
            onClick={() => setDialog({ mode: "create" })}
            type="button"
          >
            <span>+</span>
            Schedule post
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

      {canManage && clients.length === 0 && (
        <div className="overview-first-data" role="status">
          <strong>Add an agency client before scheduling content.</strong>
          <p>
            Content calendar posts are linked to your agency clients and
            campaigns.
          </p>
          <div>
            <Link href="/dashboard/customers">Add agency clients</Link>
          </div>
        </div>
      )}

      <div className="service-summary-strip">
        <article className="settings-stat-box">
          <dt>Planned</dt>
          <dd>{plannedCount}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>In progress / Review</dt>
          <dd>{inReviewCount}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>Approved / Scheduled</dt>
          <dd>{scheduledCount}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>Published</dt>
          <dd>{publishedCount}</dd>
        </article>
      </div>

      <article className="customers-card">
        <div className="customers-toolbar appointment-toolbar">
          <div className="appointment-filter-tabs">
            <button
              className={`appointment-tab${viewMode === "calendar" ? " is-active" : ""}`}
              onClick={() => setViewMode("calendar")}
              type="button"
            >
              Calendar view
            </button>
            <button
              className={`appointment-tab${viewMode === "list" ? " is-active" : ""}`}
              onClick={() => setViewMode("list")}
              type="button"
            >
              Schedule list
            </button>
          </div>

          <div className="agency-task-filters">
            <select
              aria-label="Filter by client"
              className="team-role-select"
              onChange={(event) => setClientFilter(event.currentTarget.value)}
              value={clientFilter}
            >
              <option value="">All clients</option>
              {clients.map((client) => (
                <option key={client.id} value={client.id}>
                  {client.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by status"
              className="team-role-select"
              onChange={(event) =>
                setStatusFilter(
                  event.currentTarget.value as "all" | ContentStatus,
                )
              }
              value={statusFilter}
            >
              <option value="all">All statuses</option>
              {Object.entries(statusLabels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {viewMode === "calendar" ? (
          <div className="calendar-shell">
            <div className="calendar-month-bar">
              <h2 className="team-section-title">
                {monthFormatter.format(
                  new Date(Date.UTC(monthCursor.year, monthCursor.month, 1)),
                )}
              </h2>
              <div className="team-invite-actions">
                <button
                  className="settings-copy-button"
                  onClick={() => shiftMonth(-1)}
                  type="button"
                >
                  ← Prev
                </button>
                <button
                  className="settings-copy-button"
                  onClick={() =>
                    setMonthCursor({
                      year: now.getUTCFullYear(),
                      month: now.getUTCMonth(),
                    })
                  }
                  type="button"
                >
                  Today
                </button>
                <button
                  className="settings-copy-button"
                  onClick={() => shiftMonth(1)}
                  type="button"
                >
                  Next →
                </button>
              </div>
            </div>

            <div className="calendar-weekdays">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
                <div key={day}>{day}</div>
              ))}
            </div>

            <div className="calendar-grid">
              {gridCells.map((dateStr, index) => {
                if (!dateStr) {
                  return <div className="calendar-cell is-empty" key={`e-${index}`} />;
                }

                const dayPosts = postsByDate.get(dateStr) ?? [];
                const dayNumber = Number(dateStr.slice(8, 10));

                return (
                  <div className="calendar-cell" key={dateStr}>
                    <div className="calendar-cell-top">
                      <span>{dayNumber}</span>
                      {canManage && clients.length > 0 && (
                        <button
                          aria-label={`Schedule post for ${dateStr}`}
                          className="calendar-add-day"
                          onClick={() =>
                            setDialog({ mode: "create", defaultDate: dateStr })
                          }
                          type="button"
                        >
                          +
                        </button>
                      )}
                    </div>
                    <div className="calendar-cell-posts">
                      {dayPosts.map((post) => (
                        <button
                          className={`calendar-post-pill status-${post.status}`}
                          key={post.id}
                          onClick={() =>
                            canManage
                              ? setDialog({ mode: "edit", post })
                              : undefined
                          }
                          title={`${post.title} (${post.channel})`}
                          type="button"
                        >
                          <strong>{post.title}</strong>
                          <small>{post.channel}</small>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : filteredPosts.length === 0 ? (
          <div className="service-empty-state">
            <h2>No scheduled posts match your filters</h2>
            <p>Schedule your first content post to build your agency calendar.</p>
          </div>
        ) : (
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Post</th>
                  <th>Client &amp; Campaign</th>
                  <th>Channel</th>
                  <th>Publish date</th>
                  <th>Assigned</th>
                  <th>Status</th>
                  {canManage && <th className="team-actions-col">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filteredPosts.map((post) => {
                  const clientName =
                    clientById.get(post.customer_id) ?? "Client";
                  const campaign = post.campaign_id
                    ? campaignById.get(post.campaign_id)
                    : null;
                  const assignee = post.assigned_to
                    ? staffById.get(post.assigned_to) ?? "Team member"
                    : "Unassigned";
                  const canUpdateStatus =
                    canManage || post.assigned_to === currentUserId;

                  return (
                    <tr key={post.id}>
                      <td>
                        <div className="service-name-cell">
                          <strong>{post.title}</strong>
                          {post.caption && <small>{post.caption}</small>}
                        </div>
                      </td>
                      <td>
                        <div className="service-name-cell">
                          <strong>{clientName}</strong>
                          {campaign && <small>{campaign.name}</small>}
                        </div>
                      </td>
                      <td className="team-email-cell">{post.channel}</td>
                      <td className="team-date-cell">
                        {formatDate(post.publish_date)}
                        {post.publish_time
                          ? ` · ${post.publish_time.slice(0, 5)}`
                          : ""}
                      </td>
                      <td className="team-email-cell">{assignee}</td>
                      <td>
                        {canUpdateStatus ? (
                          <select
                            aria-label={`Status for ${post.title}`}
                            className="team-role-select"
                            disabled={pendingStatusId === post.id}
                            onChange={(event) =>
                              void handleQuickStatus(
                                post.id,
                                event.currentTarget.value,
                              )
                            }
                            value={post.status}
                          >
                            {Object.entries(statusLabels).map(([key, label]) => (
                              <option key={key} value={key}>
                                {label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span
                            className={`calendar-status-badge status-${post.status}`}
                          >
                            {statusLabels[post.status]}
                          </span>
                        )}
                      </td>
                      {canManage && (
                        <td className="team-actions-col team-invite-actions">
                          <button
                            className="settings-copy-button"
                            onClick={() => setDialog({ mode: "edit", post })}
                            type="button"
                          >
                            Edit
                          </button>
                          <button
                            className="customer-secondary-button team-remove-button"
                            onClick={() => setDialog({ mode: "delete", post })}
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
        <ContentPostDialogModal
          campaigns={campaigns}
          clients={clients}
          deliverables={deliverables}
          dialog={dialog}
          onClose={() => setDialog(null)}
          onDeleted={handleDeleted}
          onSaved={handleSaved}
          staff={staff}
          tasks={tasks}
        />
      )}
    </section>
  );
}

function ContentPostDialogModal({
  dialog,
  clients,
  campaigns,
  deliverables,
  tasks,
  staff,
  onClose,
  onSaved,
  onDeleted,
}: {
  dialog: Exclude<PostDialog, null>;
  clients: ClientOption[];
  campaigns: CampaignOption[];
  deliverables: DeliverableOption[];
  tasks: TaskOption[];
  staff: StaffOption[];
  onClose: () => void;
  onSaved: (post: ContentPost) => void;
  onDeleted: (postId: string) => void;
}) {
  const isEditing = dialog.mode === "edit";
  const isDeleting = dialog.mode === "delete";
  const existing = "post" in dialog ? dialog.post : null;
  const defaultDate =
    dialog.mode === "create"
      ? dialog.defaultDate ?? new Date().toISOString().slice(0, 10)
      : existing?.publish_date ?? new Date().toISOString().slice(0, 10);

  const [selectedClientId, setSelectedClientId] = useState(
    existing?.customer_id ?? clients[0]?.id ?? "",
  );
  const [selectedCampaignId, setSelectedCampaignId] = useState(
    existing?.campaign_id ?? "",
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitLock = useRef(false);
  const [error, setError] = useState("");

  const availableCampaigns = campaigns.filter(
    (item) => !selectedClientId || item.customer_id === selectedClientId,
  );
  const availableDeliverables = deliverables.filter(
    (item) => !selectedClientId || item.customer_id === selectedClientId,
  );
  const availableTasks = tasks.filter(
    (item) => !selectedCampaignId || item.campaign_id === selectedCampaignId,
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitLock.current) return;
    submitLock.current = true;
    setIsSubmitting(true);
    setError("");

    try {
      const formData = new FormData(event.currentTarget);
      const response = await saveContentPostAction(
        isEditing && existing ? existing.id : null,
        formData,
      );
      if (!response.success) {
        setError(response.message);
        return;
      }
      if (response.post) {
        onSaved(response.post);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not save content post.",
      );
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
      const response = await deleteContentPostAction(existing.id);
      if (!response.success) {
        setError(response.message);
        return;
      }
      onDeleted(existing.id);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not delete content post.",
      );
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
        aria-labelledby="content-post-dialog-title"
        aria-modal="true"
        className="customer-dialog"
        role="dialog"
      >
        <div className="customer-dialog-heading">
          <div>
            <p className="overview-eyebrow">
              {isDeleting
                ? "REMOVE POST"
                : isEditing
                  ? "EDIT CONTENT POST"
                  : "SCHEDULE CONTENT"}
            </p>
            <h2 id="content-post-dialog-title">
              {isDeleting
                ? "Delete post?"
                : isEditing
                  ? existing?.title
                  : "Schedule post"}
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
              Remove <strong>{existing.title}</strong> from the content
              calendar?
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
                {isSubmitting ? "Deleting..." : "Delete post"}
              </button>
            </div>
          </div>
        ) : (
          <form className="settings-form" onSubmit={handleSubmit}>
            <div className="form-field">
              <label htmlFor="cp-title">Post title</label>
              <input
                defaultValue={existing?.title ?? ""}
                disabled={isSubmitting}
                id="cp-title"
                maxLength={160}
                minLength={2}
                name="title"
                placeholder="e.g. Spring Collection Reel Teaser"
                required
              />
            </div>

            <div className="service-form-row">
              <div className="form-field">
                <label htmlFor="cp-client">Client</label>
                <select
                  disabled={isSubmitting}
                  id="cp-client"
                  name="customerId"
                  onChange={(event) => {
                    setSelectedClientId(event.currentTarget.value);
                    setSelectedCampaignId("");
                  }}
                  required
                  value={selectedClientId}
                >
                  {clients.map((client) => (
                    <option key={client.id} value={client.id}>
                      {client.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label htmlFor="cp-campaign">Campaign (optional)</label>
                <select
                  disabled={isSubmitting}
                  id="cp-campaign"
                  name="campaignId"
                  onChange={(event) =>
                    setSelectedCampaignId(event.currentTarget.value)
                  }
                  value={selectedCampaignId}
                >
                  <option value="">Standalone content</option>
                  {availableCampaigns.map((campaign) => (
                    <option key={campaign.id} value={campaign.id}>
                      {campaign.campaign_number} · {campaign.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="service-form-row">
              <div className="form-field">
                <label htmlFor="cp-deliverable">Deliverable (optional)</label>
                <select
                  defaultValue={existing?.deliverable_id ?? ""}
                  disabled={isSubmitting}
                  id="cp-deliverable"
                  name="deliverableId"
                >
                  <option value="">None</option>
                  {availableDeliverables.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label htmlFor="cp-task">Linked task (optional)</label>
                <select
                  defaultValue={existing?.task_id ?? ""}
                  disabled={isSubmitting}
                  id="cp-task"
                  name="taskId"
                >
                  <option value="">None</option>
                  {availableTasks.map((task) => (
                    <option key={task.id} value={task.id}>
                      {task.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="service-form-row">
              <div className="form-field">
                <label htmlFor="cp-channel">Channel</label>
                <select
                  defaultValue={existing?.channel ?? "Social Media"}
                  disabled={isSubmitting}
                  id="cp-channel"
                  name="channel"
                  required
                >
                  {AGENCY_CHANNELS.map((channel) => (
                    <option key={channel} value={channel}>
                      {channel}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label htmlFor="cp-date">Publish date</label>
                <input
                  defaultValue={defaultDate}
                  disabled={isSubmitting}
                  id="cp-date"
                  name="publishDate"
                  required
                  type="date"
                />
              </div>

              <div className="form-field">
                <label htmlFor="cp-time">Time (optional)</label>
                <input
                  defaultValue={
                    existing?.publish_time
                      ? existing.publish_time.slice(0, 5)
                      : ""
                  }
                  disabled={isSubmitting}
                  id="cp-time"
                  name="publishTime"
                  type="time"
                />
              </div>
            </div>

            <div className="service-form-row">
              <div className="form-field">
                <label htmlFor="cp-assignee">Assigned to</label>
                <select
                  defaultValue={existing?.assigned_to ?? ""}
                  disabled={isSubmitting}
                  id="cp-assignee"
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
                <label htmlFor="cp-status">Status</label>
                <select
                  defaultValue={existing?.status ?? "planned"}
                  disabled={isSubmitting}
                  id="cp-status"
                  name="status"
                >
                  {Object.entries(statusLabels).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="cp-caption">Copy / caption</label>
              <textarea
                defaultValue={existing?.caption ?? ""}
                disabled={isSubmitting}
                id="cp-caption"
                maxLength={2000}
                name="caption"
                placeholder="Post copy, hashtags, or publishing instructions..."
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
                    : "Schedule post"}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
