"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import {
  saveEngagementAction,
  updateEngagementBillingAction,
} from "@/app/dashboard/engagements/actions";
import type {
  Engagement,
  EngagementActionResult,
  EngagementStatus,
  TaskStatus,
} from "@/lib/validations/consulting";

type ClientOption = { id: string; name: string };
type StaffOption = { userId: string; name: string };
type TaskProgressItem = {
  id: string;
  engagement_id: string;
  status: TaskStatus;
};

type EngagementDialog =
  | { mode: "create" }
  | { mode: "edit"; engagement: Engagement }
  | { mode: "billing"; engagement: Engagement }
  | null;

type FilterTab =
  | "all"
  | "active"
  | "upcoming"
  | "delayed"
  | "completed"
  | "on_hold";

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const statusLabels: Record<EngagementStatus, string> = {
  upcoming: "Upcoming",
  active: "Active",
  on_hold: "On hold",
  completed: "Completed",
  cancelled: "Cancelled",
};

const paymentLabels: Record<Engagement["payment_status"], string> = {
  paid: "Paid",
  partially_paid: "Partial",
  unpaid: "Unpaid",
};

function formatDate(value: string) {
  return dateFormatter.format(new Date(`${value.slice(0, 10)}T12:00:00Z`));
}

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

export function EngagementManagement({
  engagements: initialEngagements,
  tasks,
  clients,
  staff,
  canManage,
  loadError,
}: {
  engagements: Engagement[];
  tasks: TaskProgressItem[];
  clients: ClientOption[];
  staff: StaffOption[];
  canManage: boolean;
  loadError: string | null;
}) {
  const router = useRouter();
  const [engagements, setEngagements] =
    useState<Engagement[]>(initialEngagements);
  const [filterTab, setFilterTab] = useState<FilterTab>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [dialog, setDialog] = useState<EngagementDialog>(null);

  const today = todayIsoDate();
  const staffById = useMemo(
    () => new Map(staff.map((member) => [member.userId, member.name])),
    [staff],
  );

  const taskStatsByEngagement = useMemo(() => {
    const map = new Map<string, { total: number; done: number }>();
    for (const task of tasks) {
      const current = map.get(task.engagement_id) ?? { total: 0, done: 0 };
      current.total += 1;
      if (task.status === "done") current.done += 1;
      map.set(task.engagement_id, current);
    }
    return map;
  }, [tasks]);

  const isDelayed = (item: Engagement) =>
    (item.status === "upcoming" ||
      item.status === "active" ||
      item.status === "on_hold") &&
    item.deadline < today;

  const filteredEngagements = useMemo(() => {
    const normalized = searchQuery.trim().toLowerCase();
    return engagements.filter((item) => {
      if (filterTab === "delayed") {
        if (!isDelayed(item)) return false;
      } else if (filterTab !== "all" && item.status !== filterTab) {
        return false;
      }

      if (!normalized) return true;
      const leadName = item.lead_id ? staffById.get(item.lead_id) ?? "" : "";
      return (
        item.engagement_number.toLowerCase().includes(normalized) ||
        item.title.toLowerCase().includes(normalized) ||
        item.client_name.toLowerCase().includes(normalized) ||
        leadName.toLowerCase().includes(normalized) ||
        (item.invoice_number ?? "").toLowerCase().includes(normalized)
      );
    });
  }, [engagements, filterTab, searchQuery, staffById, today]);

  const activeCount = engagements.filter((item) => item.status === "active").length;
  const upcomingCount = engagements.filter(
    (item) => item.status === "upcoming",
  ).length;
  const delayedCount = engagements.filter(isDelayed).length;
  const collectedRevenue = engagements
    .filter((item) => item.status !== "cancelled")
    .reduce((sum, item) => sum + Number(item.amount_paid), 0);

  function handleSaved(saved: Engagement) {
    setEngagements((current) => {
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
          <p className="overview-eyebrow">CONSULTING PROJECTS</p>
          <h1>Engagements</h1>
          <p className="service-page-subtitle">
            Manage client engagements, project leads, deadlines, deliverables,
            and billing.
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
            New engagement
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
          <strong>Add a client before creating an engagement.</strong>
          <p>
            Consulting engagements are linked to your client records in Orbis.
          </p>
          <div>
            <Link href="/dashboard/customers">Add clients</Link>
          </div>
        </div>
      )}

      <div className="service-summary-strip">
        <article className="settings-stat-box">
          <dt>Active engagements</dt>
          <dd>{activeCount}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>Upcoming</dt>
          <dd>{upcomingCount}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>Past deadline</dt>
          <dd>{delayedCount}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>Collected fees</dt>
          <dd>{currencyFormatter.format(collectedRevenue)}</dd>
        </article>
      </div>

      <article className="customers-card">
        <div className="customers-toolbar appointment-toolbar">
          <div className="appointment-filter-tabs" role="tablist">
            {(
              [
                ["all", "All"],
                ["active", "Active"],
                ["upcoming", "Upcoming"],
                ["delayed", "Delayed"],
                ["completed", "Completed"],
                ["on_hold", "On hold"],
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
              aria-label="Search engagements"
              onChange={(event) => setSearchQuery(event.currentTarget.value)}
              placeholder="Search project, client, lead, or invoice..."
              type="search"
              value={searchQuery}
            />
          </label>
        </div>

        {filteredEngagements.length === 0 ? (
          <div className="service-empty-state">
            <h2>
              {engagements.length === 0
                ? "No engagements created yet"
                : "No engagements match your filters"}
            </h2>
            <p>
              {engagements.length === 0
                ? "Create your first client engagement to track objectives, deadlines, tasks, and fees."
                : "Try switching status tabs or clearing your search."}
            </p>
          </div>
        ) : (
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Engagement</th>
                  <th>Client</th>
                  <th>Lead</th>
                  <th>Timeline</th>
                  <th>Deliverables</th>
                  <th>Status</th>
                  <th>Billing</th>
                  {canManage && <th className="team-actions-col">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filteredEngagements.map((item) => {
                  const delayed = isDelayed(item);
                  const stats = taskStatsByEngagement.get(item.id) ?? {
                    total: 0,
                    done: 0,
                  };
                  const leadName = item.lead_id
                    ? staffById.get(item.lead_id) ?? "Consultant"
                    : "Unassigned";

                  return (
                    <tr key={item.id}>
                      <td>
                        <div className="service-name-cell">
                          <strong>{item.title}</strong>
                          <small>
                            {item.engagement_number}
                            {item.objective ? ` · ${item.objective}` : ""}
                          </small>
                        </div>
                      </td>
                      <td className="team-email-cell">{item.client_name}</td>
                      <td className="team-email-cell">{leadName}</td>
                      <td className="team-date-cell">
                        <div>Due {formatDate(item.deadline)}</div>
                        <small className={delayed ? "consulting-overdue-text" : ""}>
                          {delayed
                            ? "Past deadline"
                            : `Started ${formatDate(item.start_date)}`}
                        </small>
                      </td>
                      <td className="team-date-cell">
                        {stats.total > 0
                          ? `${stats.done} / ${stats.total} done`
                          : "No tasks yet"}
                      </td>
                      <td>
                        <span
                          className={`consulting-status-pill status-${item.status}`}
                        >
                          {statusLabels[item.status]}
                        </span>
                      </td>
                      <td>
                        <div className="service-name-cell">
                          <strong>
                            {currencyFormatter.format(Number(item.fee_amount))}
                          </strong>
                          <small>
                            {paymentLabels[item.payment_status]} (
                            {currencyFormatter.format(Number(item.amount_paid))})
                            {item.invoice_number ? ` · ${item.invoice_number}` : ""}
                          </small>
                        </div>
                      </td>
                      {canManage && (
                        <td className="team-actions-col team-invite-actions">
                          <button
                            className="settings-copy-button"
                            onClick={() =>
                              setDialog({ mode: "edit", engagement: item })
                            }
                            type="button"
                          >
                            Edit
                          </button>
                          <button
                            className="customer-secondary-button team-remove-button"
                            onClick={() =>
                              setDialog({ mode: "billing", engagement: item })
                            }
                            type="button"
                          >
                            Status &amp; billing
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
        <EngagementDialogModal
          clients={clients}
          dialog={dialog}
          onClose={() => setDialog(null)}
          onSaved={handleSaved}
          staff={staff}
        />
      )}
    </section>
  );
}

function EngagementDialogModal({
  dialog,
  clients,
  staff,
  onClose,
  onSaved,
}: {
  dialog: Exclude<EngagementDialog, null>;
  clients: ClientOption[];
  staff: StaffOption[];
  onClose: () => void;
  onSaved: (engagement: Engagement) => void;
}) {
  const isEditing = dialog.mode === "edit";
  const isBilling = dialog.mode === "billing";
  const existing = "engagement" in dialog ? dialog.engagement : null;

  const [isSubmitting, setIsSubmitting] = useState(false);
  const submissionInProgress = useRef(false);
  const [result, setResult] = useState<EngagementActionResult | null>(null);

  const today = todayIsoDate();

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submissionInProgress.current) return;

    submissionInProgress.current = true;
    setIsSubmitting(true);
    setResult(null);

    try {
      const formData = new FormData(event.currentTarget);
      const response = isBilling && existing
        ? await updateEngagementBillingAction(existing.id, formData)
        : await saveEngagementAction(
            isEditing && existing ? existing.id : null,
            formData,
          );

      setResult(response);
      if (response.success && response.engagement) {
        onSaved(response.engagement);
      }
    } catch (error) {
      setResult({
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "We couldn't save this engagement.",
      });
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
        aria-labelledby="engagement-dialog-title"
        aria-modal="true"
        className="customer-dialog"
        role="dialog"
      >
        <div className="customer-dialog-heading">
          <div>
            <p className="overview-eyebrow">
              {isBilling
                ? existing?.engagement_number
                : isEditing
                  ? "EDIT ENGAGEMENT"
                  : "NEW ENGAGEMENT"}
            </p>
            <h2 id="engagement-dialog-title">
              {isBilling
                ? "Status & billing"
                : isEditing
                  ? existing?.title
                  : "Create engagement"}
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

        {isBilling && existing ? (
          <form className="settings-form" onSubmit={handleSave}>
            <p className="settings-muted-note">
              {existing.client_name} · Fee{" "}
              {currencyFormatter.format(Number(existing.fee_amount))}
            </p>

            <div className="form-field">
              <label htmlFor="billing-status">Engagement status</label>
              <select
                defaultValue={existing.status}
                disabled={isSubmitting}
                id="billing-status"
                name="status"
              >
                <option value="upcoming">Upcoming</option>
                <option value="active">Active</option>
                <option value="on_hold">On hold</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>

            <div className="service-form-row">
              <div className="form-field">
                <label htmlFor="billing-paid">
                  Amount paid (max {Number(existing.fee_amount).toFixed(2)})
                </label>
                <input
                  defaultValue={Number(existing.amount_paid).toFixed(2)}
                  disabled={isSubmitting}
                  id="billing-paid"
                  max={Number(existing.fee_amount)}
                  min={0}
                  name="amountPaid"
                  required
                  step="0.01"
                  type="number"
                />
              </div>

              <div className="form-field">
                <label htmlFor="billing-invoice">Invoice reference</label>
                <input
                  defaultValue={existing.invoice_number ?? ""}
                  disabled={isSubmitting}
                  id="billing-invoice"
                  maxLength={64}
                  name="invoiceNumber"
                  placeholder="e.g. INV-2026-014"
                />
              </div>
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
                {isSubmitting ? "Saving..." : "Update engagement"}
              </button>
            </div>
          </form>
        ) : (
          <form className="settings-form" onSubmit={handleSave}>
            <div className="service-form-row">
              <div className="form-field">
                <label htmlFor="eng-client">Client</label>
                <select
                  defaultValue={existing?.customer_id ?? ""}
                  disabled={isSubmitting}
                  id="eng-client"
                  name="customerId"
                  required
                >
                  <option value="">Select a client</option>
                  {clients.map((client) => (
                    <option key={client.id} value={client.id}>
                      {client.name}
                    </option>
                  ))}
                </select>
                {fieldErrors?.customerId && (
                  <span className="field-error">{fieldErrors.customerId}</span>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="eng-lead">Project lead</label>
                <select
                  defaultValue={existing?.lead_id ?? ""}
                  disabled={isSubmitting}
                  id="eng-lead"
                  name="leadId"
                >
                  <option value="">Unassigned</option>
                  {staff.map((member) => (
                    <option key={member.userId} value={member.userId}>
                      {member.name}
                    </option>
                  ))}
                </select>
                {fieldErrors?.leadId && (
                  <span className="field-error">{fieldErrors.leadId}</span>
                )}
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="eng-title">Engagement title</label>
              <input
                defaultValue={existing?.title ?? ""}
                disabled={isSubmitting}
                id="eng-title"
                maxLength={140}
                minLength={2}
                name="title"
                placeholder="e.g. Q1 Financial Operations Audit"
                required
              />
              {fieldErrors?.title && (
                <span className="field-error">{fieldErrors.title}</span>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="eng-objective">Primary objective</label>
              <input
                defaultValue={existing?.objective ?? ""}
                disabled={isSubmitting}
                id="eng-objective"
                maxLength={500}
                name="objective"
                placeholder="Key deliverable or client outcome"
              />
              {fieldErrors?.objective && (
                <span className="field-error">{fieldErrors.objective}</span>
              )}
            </div>

            <div className="service-form-row">
              <div className="form-field">
                <label htmlFor="eng-start">Start date</label>
                <input
                  defaultValue={existing?.start_date ?? today}
                  disabled={isSubmitting}
                  id="eng-start"
                  name="startDate"
                  required
                  type="date"
                />
                {fieldErrors?.startDate && (
                  <span className="field-error">{fieldErrors.startDate}</span>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="eng-deadline">Deadline</label>
                <input
                  defaultValue={existing?.deadline ?? today}
                  disabled={isSubmitting}
                  id="eng-deadline"
                  name="deadline"
                  required
                  type="date"
                />
                {fieldErrors?.deadline && (
                  <span className="field-error">{fieldErrors.deadline}</span>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="eng-status">Status</label>
                <select
                  defaultValue={existing?.status ?? "active"}
                  disabled={isSubmitting}
                  id="eng-status"
                  name="status"
                >
                  <option value="upcoming">Upcoming</option>
                  <option value="active">Active</option>
                  <option value="on_hold">On hold</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
            </div>

            <div className="service-form-row">
              <div className="form-field">
                <label htmlFor="eng-fee">Engagement fee (USD)</label>
                <input
                  defaultValue={
                    existing ? Number(existing.fee_amount).toFixed(2) : "0.00"
                  }
                  disabled={isSubmitting}
                  id="eng-fee"
                  min={0}
                  name="feeAmount"
                  required
                  step="0.01"
                  type="number"
                />
                {fieldErrors?.feeAmount && (
                  <span className="field-error">{fieldErrors.feeAmount}</span>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="eng-paid">Amount paid</label>
                <input
                  defaultValue={
                    existing ? Number(existing.amount_paid).toFixed(2) : "0.00"
                  }
                  disabled={isSubmitting}
                  id="eng-paid"
                  min={0}
                  name="amountPaid"
                  required
                  step="0.01"
                  type="number"
                />
                {fieldErrors?.amountPaid && (
                  <span className="field-error">{fieldErrors.amountPaid}</span>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="eng-invoice">Invoice #</label>
                <input
                  defaultValue={existing?.invoice_number ?? ""}
                  disabled={isSubmitting}
                  id="eng-invoice"
                  maxLength={64}
                  name="invoiceNumber"
                  placeholder="Optional"
                />
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="eng-description">Scope &amp; notes</label>
              <textarea
                defaultValue={existing?.description ?? ""}
                disabled={isSubmitting}
                id="eng-description"
                maxLength={2000}
                name="description"
                placeholder="Milestones, deliverables, or client context..."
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
                    : "Create engagement"}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
