"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { submitClientReviewDecisionAction } from "@/app/review/[token]/actions";

type ReviewPayload = {
  id: string;
  businessName: string;
  clientName: string;
  campaignName: string | null;
  title: string;
  description: string | null;
  deliverableType: string;
  dueDate: string | null;
  status:
    | "draft"
    | "in_progress"
    | "ready_for_review"
    | "changes_requested"
    | "approved"
    | "completed";
  currentVersion: number;
  versions: {
    id: string;
    versionNumber: number;
    notes: string | null;
    filePath: string | null;
    fileName: string | null;
    fileMimeType: string | null;
    externalUrl: string | null;
    createdAt: string;
  }[];
  reviews: {
    id: string;
    versionNumber: number;
    reviewerName: string;
    reviewerRole: "client" | "agency";
    decision: "comment" | "changes_requested" | "approved";
    comment: string | null;
    createdAt: string;
  }[];
};

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const statusLabels: Record<ReviewPayload["status"], string> = {
  draft: "Draft",
  in_progress: "In progress",
  ready_for_review: "Ready for your review",
  changes_requested: "Changes requested",
  approved: "Approved",
  completed: "Completed",
};

function formatDate(value: string) {
  return dateFormatter.format(new Date(`${value.slice(0, 10)}T12:00:00Z`));
}

export function ClientReviewPortal({
  deliverable,
  reviewToken,
  signedUrlByPath,
}: {
  deliverable: ReviewPayload;
  reviewToken: string;
  signedUrlByPath: Record<string, string>;
}) {
  const router = useRouter();
  const [decision, setDecision] = useState<
    "approved" | "changes_requested" | "comment"
  >(
    deliverable.status === "ready_for_review" ? "approved" : "comment",
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitLock = useRef(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const latestVersion = deliverable.versions[0] ?? null;
  const latestSignedUrl = latestVersion?.filePath
    ? signedUrlByPath[latestVersion.filePath]
    : null;
  const canDecide = deliverable.status === "ready_for_review";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitLock.current) return;

    submitLock.current = true;
    setIsSubmitting(true);
    setFeedback(null);

    try {
      const formData = new FormData(event.currentTarget);
      formData.set("decision", decision);
      const response = await submitClientReviewDecisionAction(
        reviewToken,
        formData,
      );
      setFeedback({
        type: response.success ? "success" : "error",
        text: response.message,
      });
      if (response.success) {
        event.currentTarget.reset();
        router.refresh();
      }
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Could not submit your review.",
      });
    } finally {
      submitLock.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <Link className="brand" href={`/review/${reviewToken}`}>
          <span className="brand-mark" aria-hidden="true">
            ◉
          </span>
          Orbis · {deliverable.businessName}
        </Link>
        <span className={`deliverable-status-pill status-${deliverable.status}`}>
          {statusLabels[deliverable.status]}
        </span>
      </header>

      <section className="client-review-shell">
        <header className="module-manager-heading">
          <p className="overview-eyebrow">
            CLIENT REVIEW · {deliverable.clientName}
            {deliverable.campaignName ? ` · ${deliverable.campaignName}` : ""}
          </p>
          <h1>{deliverable.title}</h1>
          {deliverable.description && <p>{deliverable.description}</p>}
        </header>

        <div className="settings-grid">
          <article className="settings-card">
            <div className="settings-card-header">
              <div>
                <h2>
                  {latestVersion
                    ? `Latest asset (v${latestVersion.versionNumber})`
                    : "No asset submitted yet"}
                </h2>
                {latestVersion?.notes && <p>{latestVersion.notes}</p>}
              </div>
              {deliverable.dueDate && (
                <span className="settings-role-pill">
                  Due {formatDate(deliverable.dueDate)}
                </span>
              )}
            </div>

            {latestVersion && (
              <div className="deliverable-preview-box">
                {latestSignedUrl &&
                latestVersion.fileMimeType?.startsWith("image/") ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    alt={latestVersion.fileName || deliverable.title}
                    className="deliverable-preview-media"
                    src={latestSignedUrl}
                  />
                ) : latestSignedUrl &&
                  latestVersion.fileMimeType?.startsWith("video/") ? (
                  <video
                    className="deliverable-preview-media"
                    controls
                    src={latestSignedUrl}
                  />
                ) : null}

                <div className="team-invite-actions">
                  {latestSignedUrl && (
                    <a
                      className="customer-primary-button"
                      href={latestSignedUrl}
                      rel="noreferrer"
                      target="_blank"
                    >
                      Open {latestVersion.fileName || "attached file"}
                    </a>
                  )}
                  {latestVersion.externalUrl && (
                    <a
                      className="customer-secondary-button"
                      href={latestVersion.externalUrl}
                      rel="noreferrer"
                      target="_blank"
                    >
                      Open external design link
                    </a>
                  )}
                </div>
              </div>
            )}

            {deliverable.versions.length > 1 && (
              <div className="customer-appointments-section">
                <h3>Previous versions</h3>
                <ul className="customer-appointment-list">
                  {deliverable.versions.slice(1).map((version) => {
                    const url = version.filePath
                      ? signedUrlByPath[version.filePath]
                      : null;
                    return (
                      <li className="task-comment-item" key={version.id}>
                        <div className="task-comment-meta">
                          <strong>Version v{version.versionNumber}</strong>
                          <small>{formatDate(version.createdAt)}</small>
                        </div>
                        {version.notes && <p>{version.notes}</p>}
                        <div className="team-invite-actions">
                          {url && (
                            <a
                              className="settings-inline-link"
                              href={url}
                              rel="noreferrer"
                              target="_blank"
                            >
                              {version.fileName || "Download file"}
                            </a>
                          )}
                          {version.externalUrl && (
                            <a
                              className="settings-inline-link"
                              href={version.externalUrl}
                              rel="noreferrer"
                              target="_blank"
                            >
                              External link
                            </a>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </article>

          <article className="settings-card">
            <div className="settings-card-header">
              <div>
                <h2>Your feedback &amp; approval</h2>
                <p>
                  {canDecide
                    ? "Review this version and approve it or request changes."
                    : "Leave a comment or inspect the approval history below."}
                </p>
              </div>
            </div>

            {deliverable.currentVersion > 0 && (
              <form className="settings-form" onSubmit={handleSubmit}>
                <div className="service-form-row">
                  <div className="form-field">
                    <label htmlFor="rev-name">Your name</label>
                    <input
                      disabled={isSubmitting}
                      id="rev-name"
                      maxLength={120}
                      name="reviewerName"
                      placeholder="Full name"
                      required
                    />
                  </div>
                  <div className="form-field">
                    <label htmlFor="rev-email">Email (optional)</label>
                    <input
                      disabled={isSubmitting}
                      id="rev-email"
                      maxLength={254}
                      name="reviewerEmail"
                      placeholder="you@company.com"
                      type="email"
                    />
                  </div>
                </div>

                {canDecide && (
                  <div className="appointment-filter-tabs">
                    <button
                      className={`appointment-tab${decision === "approved" ? " is-active" : ""}`}
                      onClick={() => setDecision("approved")}
                      type="button"
                    >
                      Approve deliverable
                    </button>
                    <button
                      className={`appointment-tab${decision === "changes_requested" ? " is-active" : ""}`}
                      onClick={() => setDecision("changes_requested")}
                      type="button"
                    >
                      Request changes
                    </button>
                    <button
                      className={`appointment-tab${decision === "comment" ? " is-active" : ""}`}
                      onClick={() => setDecision("comment")}
                      type="button"
                    >
                      Comment only
                    </button>
                  </div>
                )}

                <div className="form-field">
                  <label htmlFor="rev-comment">
                    {decision === "changes_requested"
                      ? "What changes are needed?"
                      : "Comments (optional)"}
                  </label>
                  <textarea
                    disabled={isSubmitting}
                    id="rev-comment"
                    maxLength={2000}
                    name="comment"
                    placeholder="Share feedback for the creative team..."
                    required={decision === "changes_requested"}
                    rows={3}
                  />
                </div>

                {feedback && (
                  <p
                    className={
                      feedback.type === "success"
                        ? "settings-success-notice"
                        : "customer-page-error"
                    }
                  >
                    {feedback.text}
                  </p>
                )}

                <div className="settings-form-actions">
                  <button
                    className={
                      decision === "changes_requested"
                        ? "customer-danger-button"
                        : "customer-primary-button"
                    }
                    disabled={isSubmitting}
                    type="submit"
                  >
                    {isSubmitting
                      ? "Submitting..."
                      : decision === "approved"
                        ? "Approve deliverable"
                        : decision === "changes_requested"
                          ? "Request changes"
                          : "Post comment"}
                  </button>
                </div>
              </form>
            )}

            <div className="customer-appointments-section">
              <h3>Approval &amp; comment history</h3>
              {deliverable.reviews.length === 0 ? (
                <p className="settings-muted-note">No feedback yet.</p>
              ) : (
                <ul className="customer-appointment-list">
                  {deliverable.reviews.map((review) => (
                    <li className="task-comment-item" key={review.id}>
                      <div className="task-comment-meta">
                        <strong>
                          {review.reviewerName} · v{review.versionNumber}
                        </strong>
                        <small>{formatDate(review.createdAt)}</small>
                      </div>
                      {review.comment && <p>{review.comment}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </article>
        </div>
      </section>
    </main>
  );
}
