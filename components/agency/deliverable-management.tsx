"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import {
  addAgencyDeliverableCommentAction,
  saveDeliverableAction,
  submitDeliverableVersionAction,
} from "@/app/dashboard/deliverables/actions";
import type {
  Deliverable,
  DeliverableReview,
  DeliverableStatus,
  DeliverableType,
  DeliverableVersion,
} from "@/lib/validations/agency";

type ClientOption = { id: string; label: string };
type CampaignOption = {
  id: string;
  customer_id: string;
  campaign_number: string;
  name: string;
};
type TaskOption = {
  id: string;
  campaign_id: string;
  title: string;
  status: string;
};
type StaffOption = { userId: string; name: string };

type DeliverableDialog =
  | { mode: "create" }
  | { mode: "edit"; deliverable: Deliverable }
  | { mode: "detail"; deliverable: Deliverable }
  | null;

type FilterTab = "all" | DeliverableStatus;

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const statusLabels: Record<DeliverableStatus, string> = {
  draft: "Draft",
  in_progress: "In progress",
  ready_for_review: "Ready for review",
  changes_requested: "Changes requested",
  approved: "Approved",
  completed: "Completed",
};

const typeLabels: Record<DeliverableType, string> = {
  design: "Design",
  social_creative: "Social creative",
  video: "Video",
  copy_content: "Copy & content",
  presentation: "Presentation",
  other: "Other",
};

const decisionLabels: Record<DeliverableReview["decision"], string> = {
  comment: "Comment",
  changes_requested: "Requested changes",
  approved: "Approved",
};

function formatDate(value: string) {
  return dateFormatter.format(new Date(`${value.slice(0, 10)}T12:00:00Z`));
}

export function DeliverableManagement({
  deliverables: initialDeliverables,
  versions: initialVersions,
  reviews: initialReviews,
  signedUrlByPath,
  clients,
  campaigns,
  tasks,
  staff,
  currentUserId,
  canManage,
  loadError,
}: {
  deliverables: Deliverable[];
  versions: DeliverableVersion[];
  reviews: DeliverableReview[];
  signedUrlByPath: Record<string, string>;
  clients: ClientOption[];
  campaigns: CampaignOption[];
  tasks: TaskOption[];
  staff: StaffOption[];
  currentUserId: string;
  canManage: boolean;
  loadError: string | null;
}) {
  const router = useRouter();
  const [deliverables, setDeliverables] =
    useState<Deliverable[]>(initialDeliverables);
  const [versions] = useState<DeliverableVersion[]>(initialVersions);
  const [reviews, setReviews] = useState<DeliverableReview[]>(initialReviews);
  const [filterTab, setFilterTab] = useState<FilterTab>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [dialog, setDialog] = useState<DeliverableDialog>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const clientById = useMemo(
    () => new Map(clients.map((item) => [item.id, item.label])),
    [clients],
  );
  const campaignById = useMemo(
    () => new Map(campaigns.map((item) => [item.id, item])),
    [campaigns],
  );
  const taskById = useMemo(
    () => new Map(tasks.map((item) => [item.id, item])),
    [tasks],
  );
  const staffById = useMemo(
    () => new Map(staff.map((item) => [item.userId, item.name])),
    [staff],
  );

  const versionsByDeliverable = useMemo(() => {
    const map = new Map<string, DeliverableVersion[]>();
    for (const version of versions) {
      const list = map.get(version.deliverable_id) ?? [];
      list.push(version);
      map.set(version.deliverable_id, list);
    }
    return map;
  }, [versions]);

  const reviewsByDeliverable = useMemo(() => {
    const map = new Map<string, DeliverableReview[]>();
    for (const review of reviews) {
      const list = map.get(review.deliverable_id) ?? [];
      list.push(review);
      map.set(review.deliverable_id, list);
    }
    return map;
  }, [reviews]);

  const filteredDeliverables = useMemo(() => {
    const normalized = searchQuery.trim().toLowerCase();
    return deliverables.filter((item) => {
      if (filterTab !== "all" && item.status !== filterTab) return false;
      if (!normalized) return true;
      const clientLabel = clientById.get(item.customer_id) ?? "";
      const campaignName = item.campaign_id
        ? campaignById.get(item.campaign_id)?.name ?? ""
        : "";
      const assignee = item.assigned_to
        ? staffById.get(item.assigned_to) ?? ""
        : "";
      return (
        item.title.toLowerCase().includes(normalized) ||
        clientLabel.toLowerCase().includes(normalized) ||
        campaignName.toLowerCase().includes(normalized) ||
        assignee.toLowerCase().includes(normalized)
      );
    });
  }, [
    deliverables,
    filterTab,
    searchQuery,
    clientById,
    campaignById,
    staffById,
  ]);

  const inWorkCount = deliverables.filter(
    (item) => item.status === "draft" || item.status === "in_progress",
  ).length;
  const readyCount = deliverables.filter(
    (item) => item.status === "ready_for_review",
  ).length;
  const changesCount = deliverables.filter(
    (item) => item.status === "changes_requested",
  ).length;
  const approvedCount = deliverables.filter(
    (item) => item.status === "approved" || item.status === "completed",
  ).length;

  async function handleCopyReviewLink(deliverable: Deliverable) {
    try {
      const url = `${window.location.origin}/review/${deliverable.review_token}`;
      await navigator.clipboard.writeText(url);
      setCopiedId(deliverable.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setCopiedId(null);
    }
  }

  function handleDeliverableSaved(saved: Deliverable) {
    setDeliverables((current) => {
      const exists = current.some((item) => item.id === saved.id);
      return exists
        ? current.map((item) => (item.id === saved.id ? saved : item))
        : [saved, ...current];
    });
    setDialog(null);
    router.refresh();
  }

  return (
    <section className="settings-page">
      <header className="service-page-header">
        <div>
          <p className="overview-eyebrow">CREATIVE WORKFLOW</p>
          <h1>Deliverables &amp; Approvals</h1>
          <p className="service-page-subtitle">
            Manage creative assets, submit versions for client review, track
            feedback, and log approvals.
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
            New deliverable
          </button>
        )}
      </header>

      {loadError && (
        <p className="customer-page-error" role="alert">
          {loadError}
        </p>
      )}

      {canManage && clients.length === 0 && (
        <div className="overview-first-data" role="status">
          <strong>Add an agency client before creating deliverables.</strong>
          <p>
            Deliverables connect to your agency clients, campaigns, and tasks.
          </p>
          <div>
            <Link href="/dashboard/customers">Add agency clients</Link>
          </div>
        </div>
      )}

      <div className="service-summary-strip">
        <article className="settings-stat-box">
          <dt>Draft / In progress</dt>
          <dd>{inWorkCount}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>Ready for review</dt>
          <dd>{readyCount}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>Changes requested</dt>
          <dd>{changesCount}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>Approved / Completed</dt>
          <dd>{approvedCount}</dd>
        </article>
      </div>

      <article className="customers-card">
        <div className="customers-toolbar appointment-toolbar">
          <div className="appointment-filter-tabs" role="tablist">
            {(
              [
                ["all", "All"],
                ["draft", "Draft"],
                ["in_progress", "In progress"],
                ["ready_for_review", "Ready for review"],
                ["changes_requested", "Changes requested"],
                ["approved", "Approved"],
                ["completed", "Completed"],
              ] as const
            ).map(([key, label]) => (
              <button
                aria-selected={filterTab === key}
                className={`appointment-tab${filterTab === key ? " is-active" : ""}`}
                key={key}
                onClick={() => setFilterTab(key)}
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
              aria-label="Search deliverables"
              onChange={(event) => setSearchQuery(event.currentTarget.value)}
              placeholder="Search deliverable, client, campaign..."
              type="search"
              value={searchQuery}
            />
          </label>
        </div>

        {filteredDeliverables.length === 0 ? (
          <div className="service-empty-state">
            <h2>
              {deliverables.length === 0
                ? "No creative deliverables yet"
                : "No deliverables match your filters"}
            </h2>
            <p>
              {deliverables.length === 0
                ? "Create a deliverable, attach assets or design links, and share a secure review link with your client."
                : "Try switching status tabs or clearing your search."}
            </p>
          </div>
        ) : (
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Deliverable</th>
                  <th>Client &amp; Campaign</th>
                  <th>Assigned</th>
                  <th>Version</th>
                  <th>Due date</th>
                  <th>Status</th>
                  <th className="team-actions-col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredDeliverables.map((item) => {
                  const clientName =
                    clientById.get(item.customer_id) ?? "Client";
                  const campaign = item.campaign_id
                    ? campaignById.get(item.campaign_id)
                    : null;
                  const linkedTask = item.task_id
                    ? taskById.get(item.task_id)
                    : null;
                  const assignee = item.assigned_to
                    ? staffById.get(item.assigned_to) ?? "Team member"
                    : "Unassigned";

                  return (
                    <tr key={item.id}>
                      <td>
                        <div className="service-name-cell">
                          <strong>{item.title}</strong>
                          <small>
                            {typeLabels[item.deliverable_type]}
                            {linkedTask ? ` · Task: ${linkedTask.title}` : ""}
                          </small>
                        </div>
                      </td>
                      <td>
                        <div className="service-name-cell">
                          <strong>{clientName}</strong>
                          {campaign && <small>{campaign.name}</small>}
                        </div>
                      </td>
                      <td className="team-email-cell">{assignee}</td>
                      <td className="team-date-cell">
                        {item.current_version > 0
                          ? `v${item.current_version}`
                          : "No assets"}
                      </td>
                      <td className="team-date-cell">
                        {item.due_date ? formatDate(item.due_date) : "—"}
                      </td>
                      <td>
                        <span
                          className={`deliverable-status-pill status-${item.status}`}
                        >
                          {statusLabels[item.status]}
                        </span>
                      </td>
                      <td className="team-actions-col team-invite-actions">
                        <button
                          className="settings-copy-button"
                          onClick={() =>
                            setDialog({ mode: "detail", deliverable: item })
                          }
                          type="button"
                        >
                          Versions &amp; review
                        </button>
                        <button
                          className="settings-copy-button"
                          onClick={() => void handleCopyReviewLink(item)}
                          type="button"
                        >
                          {copiedId === item.id ? "Copied" : "Client link"}
                        </button>
                        {canManage && (
                          <button
                            className="settings-copy-button"
                            onClick={() =>
                              setDialog({ mode: "edit", deliverable: item })
                            }
                            type="button"
                          >
                            Edit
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

      {dialog && dialog.mode !== "detail" && (
        <DeliverableFormModal
          campaigns={campaigns}
          clients={clients}
          dialog={dialog}
          onClose={() => setDialog(null)}
          onSaved={handleDeliverableSaved}
          staff={staff}
          tasks={tasks}
        />
      )}

      {dialog && dialog.mode === "detail" && (
        <DeliverableDetailModal
          canSubmitVersion={
            canManage || dialog.deliverable.assigned_to === currentUserId
          }
          clientName={
            clientById.get(dialog.deliverable.customer_id) ?? "Client"
          }
          campaignName={
            dialog.deliverable.campaign_id
              ? campaignById.get(dialog.deliverable.campaign_id)?.name ?? null
              : null
          }
          deliverable={dialog.deliverable}
          onClose={() => setDialog(null)}
          onCommentAdded={(review) =>
            setReviews((current) => [review, ...current])
          }
          onUpdated={(updated) => {
            setDeliverables((current) =>
              current.map((item) => (item.id === updated.id ? updated : item)),
            );
            setDialog({ mode: "detail", deliverable: updated });
            router.refresh();
          }}
          reviews={reviewsByDeliverable.get(dialog.deliverable.id) ?? []}
          signedUrlByPath={signedUrlByPath}
          versions={versionsByDeliverable.get(dialog.deliverable.id) ?? []}
        />
      )}
    </section>
  );
}

function DeliverableFormModal({
  dialog,
  clients,
  campaigns,
  tasks,
  staff,
  onClose,
  onSaved,
}: {
  dialog: { mode: "create" } | { mode: "edit"; deliverable: Deliverable };
  clients: ClientOption[];
  campaigns: CampaignOption[];
  tasks: TaskOption[];
  staff: StaffOption[];
  onClose: () => void;
  onSaved: (deliverable: Deliverable) => void;
}) {
  const isEditing = dialog.mode === "edit";
  const existing = "deliverable" in dialog ? dialog.deliverable : null;

  const [selectedClientId, setSelectedClientId] = useState(
    existing?.customer_id ?? clients[0]?.id ?? "",
  );
  const [selectedCampaignId, setSelectedCampaignId] = useState(
    existing?.campaign_id ?? "",
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitLock = useRef(false);
  const [error, setError] = useState("");

  const availableCampaigns = useMemo(
    () =>
      campaigns.filter(
        (campaign) =>
          !selectedClientId || campaign.customer_id === selectedClientId,
      ),
    [campaigns, selectedClientId],
  );
  const availableTasks = useMemo(
    () =>
      tasks.filter(
        (task) =>
          !selectedCampaignId || task.campaign_id === selectedCampaignId,
      ),
    [tasks, selectedCampaignId],
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitLock.current) return;

    submitLock.current = true;
    setIsSubmitting(true);
    setError("");

    try {
      const formData = new FormData(event.currentTarget);
      const response = await saveDeliverableAction(
        isEditing && existing ? existing.id : null,
        formData,
      );
      if (!response.success) {
        setError(response.message);
        return;
      }
      if (response.deliverable) {
        onSaved(response.deliverable);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not save deliverable.",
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
        aria-labelledby="deliverable-dialog-title"
        aria-modal="true"
        className="customer-dialog"
        role="dialog"
      >
        <div className="customer-dialog-heading">
          <div>
            <p className="overview-eyebrow">
              {isEditing ? "EDIT DELIVERABLE" : "NEW DELIVERABLE"}
            </p>
            <h2 id="deliverable-dialog-title">
              {isEditing ? existing?.title : "Create deliverable"}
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

        <form className="settings-form" onSubmit={handleSubmit}>
          <div className="form-field">
            <label htmlFor="deliv-title">Title</label>
            <input
              defaultValue={existing?.title ?? ""}
              disabled={isSubmitting}
              id="deliv-title"
              maxLength={160}
              minLength={2}
              name="title"
              placeholder="e.g. Launch Reel Cut v1, Brand Deck"
              required
            />
          </div>

          <div className="service-form-row">
            <div className="form-field">
              <label htmlFor="deliv-client">Client</label>
              <select
                disabled={isSubmitting}
                id="deliv-client"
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
              <label htmlFor="deliv-campaign">Campaign (optional)</label>
              <select
                disabled={isSubmitting}
                id="deliv-campaign"
                name="campaignId"
                onChange={(event) =>
                  setSelectedCampaignId(event.currentTarget.value)
                }
                value={selectedCampaignId}
              >
                <option value="">No specific campaign</option>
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
              <label htmlFor="deliv-task">Linked task (optional)</label>
              <select
                defaultValue={existing?.task_id ?? ""}
                disabled={isSubmitting}
                id="deliv-task"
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

            <div className="form-field">
              <label htmlFor="deliv-type">Deliverable type</label>
              <select
                defaultValue={existing?.deliverable_type ?? "design"}
                disabled={isSubmitting}
                id="deliv-type"
                name="deliverableType"
              >
                <option value="design">Design</option>
                <option value="social_creative">Social creative</option>
                <option value="video">Video</option>
                <option value="copy_content">Copy &amp; content</option>
                <option value="presentation">Presentation</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>

          <div className="service-form-row">
            <div className="form-field">
              <label htmlFor="deliv-assignee">Assigned to</label>
              <select
                defaultValue={existing?.assigned_to ?? ""}
                disabled={isSubmitting}
                id="deliv-assignee"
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
              <label htmlFor="deliv-due">Due date</label>
              <input
                defaultValue={existing?.due_date ?? ""}
                disabled={isSubmitting}
                id="deliv-due"
                name="dueDate"
                type="date"
              />
            </div>

            <div className="form-field">
              <label htmlFor="deliv-status">Status</label>
              <select
                defaultValue={existing?.status ?? "draft"}
                disabled={isSubmitting}
                id="deliv-status"
                name="status"
              >
                <option value="draft">Draft</option>
                <option value="in_progress">In progress</option>
                <option value="ready_for_review">Ready for review</option>
                <option value="changes_requested">Changes requested</option>
                <option value="approved">Approved</option>
                <option value="completed">Completed</option>
              </select>
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="deliv-desc">Brief / description</label>
            <textarea
              defaultValue={existing?.description ?? ""}
              disabled={isSubmitting}
              id="deliv-desc"
              maxLength={2000}
              name="description"
              placeholder="Dimensions, specs, messaging, or review criteria..."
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
                  : "Create deliverable"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function DeliverableDetailModal({
  deliverable,
  clientName,
  campaignName,
  versions,
  reviews,
  signedUrlByPath,
  canSubmitVersion,
  onClose,
  onUpdated,
  onCommentAdded,
}: {
  deliverable: Deliverable;
  clientName: string;
  campaignName: string | null;
  versions: DeliverableVersion[];
  reviews: DeliverableReview[];
  signedUrlByPath: Record<string, string>;
  canSubmitVersion: boolean;
  onClose: () => void;
  onUpdated: (updated: Deliverable) => void;
  onCommentAdded: (review: DeliverableReview) => void;
}) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [versionFeedback, setVersionFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [commentText, setCommentText] = useState("");
  const [commentError, setCommentError] = useState("");
  const [copied, setCopied] = useState(false);

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/review/${deliverable.review_token}`,
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  async function handleSubmitVersion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmitVersion || isSubmitting) return;

    setIsSubmitting(true);
    setVersionFeedback(null);

    try {
      const formData = new FormData(event.currentTarget);
      formData.set("deliverableId", deliverable.id);
      const response = await submitDeliverableVersionAction(formData);
      if (!response.success) {
        setVersionFeedback({ type: "error", text: response.message });
        return;
      }
      event.currentTarget.reset();
      setVersionFeedback({
        type: "success",
        text: response.message ?? "Version submitted.",
      });
      if (response.deliverable) {
        onUpdated(response.deliverable);
      }
    } catch (err) {
      setVersionFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Could not submit deliverable version.",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handlePostComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting || !commentText.trim()) return;
    setIsSubmitting(true);
    setCommentError("");

    try {
      const response = await addAgencyDeliverableCommentAction(
        deliverable.id,
        commentText,
      );
      if (!response.success) {
        setCommentError(response.message);
        return;
      }
      onCommentAdded(response.review);
      setCommentText("");
      router.refresh();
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
        aria-labelledby="deliverable-detail-title"
        aria-modal="true"
        className="customer-dialog deliverable-detail-dialog"
        role="dialog"
      >
        <div className="customer-dialog-heading">
          <div>
            <p className="overview-eyebrow">
              {typeLabels[deliverable.deliverable_type].toUpperCase()} ·{" "}
              {clientName}
              {campaignName ? ` · ${campaignName}` : ""}
            </p>
            <h2 id="deliverable-detail-title">{deliverable.title}</h2>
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

        <div className="deliverable-detail-body">
          <div className="deliverable-portal-bar">
            <div>
              <span
                className={`deliverable-status-pill status-${deliverable.status}`}
              >
                {statusLabels[deliverable.status]}
              </span>
              <span className="settings-muted-note">
                {" "}
                · Current version:{" "}
                {deliverable.current_version > 0
                  ? `v${deliverable.current_version}`
                  : "None"}
              </span>
            </div>
            <div className="team-invite-actions">
              <button
                className="settings-copy-button"
                onClick={() => void handleCopyLink()}
                type="button"
              >
                {copied ? "Copied link" : "Copy client review link"}
              </button>
              <Link
                className="settings-copy-button"
                href={`/review/${deliverable.review_token}`}
                target="_blank"
              >
                Open client view
              </Link>
            </div>
          </div>

          {canSubmitVersion && (
            <form
              className="settings-form deliverable-upload-box"
              onSubmit={handleSubmitVersion}
            >
              <h3>Submit asset or new revision</h3>
              <div className="service-form-row">
                <div className="form-field">
                  <label htmlFor="ver-file">
                    Upload file (Image, PDF, Video up to 50 MB)
                  </label>
                  <input
                    accept="image/*,application/pdf,video/mp4,video/webm,video/quicktime"
                    disabled={isSubmitting}
                    id="ver-file"
                    name="assetFile"
                    type="file"
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="ver-url">
                    Or external design link (Figma, Drive, Frame.io)
                  </label>
                  <input
                    disabled={isSubmitting}
                    id="ver-url"
                    maxLength={1000}
                    name="externalUrl"
                    placeholder="https://..."
                    type="url"
                  />
                </div>
              </div>
              <div className="form-field">
                <label htmlFor="ver-notes">Version notes</label>
                <input
                  disabled={isSubmitting}
                  id="ver-notes"
                  maxLength={1000}
                  name="notes"
                  placeholder="What changed in this version?"
                />
              </div>
              <div className="settings-modules-header">
                <label className="module-toggle">
                  <input
                    defaultChecked
                    disabled={isSubmitting}
                    name="submitForReview"
                    type="checkbox"
                  />
                  <span>Submit for client review immediately</span>
                </label>
                <button
                  className="customer-primary-button"
                  disabled={isSubmitting}
                  type="submit"
                >
                  {isSubmitting
                    ? "Uploading..."
                    : `Save version v${deliverable.current_version + 1}`}
                </button>
              </div>
              {versionFeedback && (
                <p
                  className={
                    versionFeedback.type === "success"
                      ? "settings-success-notice"
                      : "customer-page-error"
                  }
                >
                  {versionFeedback.text}
                </p>
              )}
            </form>
          )}

          <div className="deliverable-history-grid">
            <div className="customer-appointments-section">
              <h3>Revision history ({versions.length})</h3>
              {versions.length === 0 ? (
                <p className="settings-muted-note">
                  No versions submitted yet.
                </p>
              ) : (
                <ul className="customer-appointment-list">
                  {versions.map((version) => {
                    const signedUrl = version.file_path
                      ? signedUrlByPath[version.file_path]
                      : null;
                    return (
                      <li className="task-comment-item" key={version.id}>
                        <div className="task-comment-meta">
                          <strong>Version v{version.version_number}</strong>
                          <small>{formatDate(version.created_at)}</small>
                        </div>
                        {version.notes && <p>{version.notes}</p>}
                        <div className="team-invite-actions">
                          {signedUrl && (
                            <a
                              className="settings-inline-link"
                              href={signedUrl}
                              rel="noreferrer"
                              target="_blank"
                            >
                              {version.file_name || "Download asset"}
                            </a>
                          )}
                          {version.external_url && (
                            <a
                              className="settings-inline-link"
                              href={version.external_url}
                              rel="noreferrer"
                              target="_blank"
                            >
                              Open external link
                            </a>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="customer-appointments-section">
              <h3>Approval &amp; feedback history ({reviews.length})</h3>
              {reviews.length === 0 ? (
                <p className="settings-muted-note">
                  No client feedback or approvals recorded yet.
                </p>
              ) : (
                <ul className="customer-appointment-list">
                  {reviews.map((review) => (
                    <li className="task-comment-item" key={review.id}>
                      <div className="task-comment-meta">
                        <strong>
                          {review.reviewer_name} ({review.reviewer_role}) · v
                          {review.version_number}
                        </strong>
                        <small>{formatDate(review.created_at)}</small>
                      </div>
                      <span
                        className={`deliverable-status-pill status-${
                          review.decision === "approved"
                            ? "approved"
                            : review.decision === "changes_requested"
                              ? "changes_requested"
                              : "in_progress"
                        }`}
                      >
                        {decisionLabels[review.decision]}
                      </span>
                      {review.comment && <p>{review.comment}</p>}
                    </li>
                  ))}
                </ul>
              )}

              <form className="settings-form" onSubmit={handlePostComment}>
                <div className="form-field">
                  <label htmlFor="agency-review-comment">
                    Add agency note
                  </label>
                  <input
                    disabled={isSubmitting}
                    id="agency-review-comment"
                    maxLength={2000}
                    onChange={(event) =>
                      setCommentText(event.currentTarget.value)
                    }
                    placeholder="Reply to client feedback..."
                    value={commentText}
                  />
                </div>
                {commentError && (
                  <p className="customer-page-error">{commentError}</p>
                )}
                <div className="customer-dialog-actions">
                  <button
                    className="customer-secondary-button"
                    disabled={isSubmitting || !commentText.trim()}
                    type="submit"
                  >
                    Post note
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
