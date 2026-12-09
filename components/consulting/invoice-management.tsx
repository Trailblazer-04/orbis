"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import {
  deleteEngagementInvoiceAction,
  recordInvoicePaymentAction,
  saveEngagementInvoiceAction,
  type InvoiceActionResult,
} from "@/app/dashboard/invoices/actions";
import type { EngagementInvoice } from "@/lib/validations/consulting";

type EngagementSummary = {
  id: string;
  engagement_number: string;
  title: string;
  client_name: string;
  fee_amount: number;
  amount_paid: number;
};

type InvoiceDialog =
  | { mode: "create" }
  | { mode: "edit"; invoice: EngagementInvoice }
  | { mode: "payment"; invoice: EngagementInvoice }
  | { mode: "delete"; invoice: EngagementInvoice }
  | null;

type FilterTab = "all" | "unpaid" | "partially_paid" | "paid" | "overdue";

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const statusLabels: Record<EngagementInvoice["status"], string> = {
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

export function InvoiceManagement({
  invoices: initialInvoices,
  engagements,
  canManage,
  loadError,
}: {
  invoices: EngagementInvoice[];
  engagements: EngagementSummary[];
  canManage: boolean;
  loadError: string | null;
}) {
  const router = useRouter();
  const [invoices, setInvoices] =
    useState<EngagementInvoice[]>(initialInvoices);
  const [filterTab, setFilterTab] = useState<FilterTab>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [dialog, setDialog] = useState<InvoiceDialog>(null);

  const today = todayIsoDate();
  const engagementById = useMemo(
    () => new Map(engagements.map((item) => [item.id, item])),
    [engagements],
  );

  const isOverdue = (invoice: EngagementInvoice) =>
    invoice.status !== "paid" && invoice.due_date < today;

  const filteredInvoices = useMemo(() => {
    const normalized = searchQuery.trim().toLowerCase();
    return invoices.filter((invoice) => {
      if (filterTab === "overdue") {
        if (!isOverdue(invoice)) return false;
      } else if (filterTab !== "all" && invoice.status !== filterTab) {
        return false;
      }

      if (!normalized) return true;
      const engagement = engagementById.get(invoice.engagement_id);
      return (
        invoice.invoice_number.toLowerCase().includes(normalized) ||
        invoice.title.toLowerCase().includes(normalized) ||
        (engagement?.title ?? "").toLowerCase().includes(normalized) ||
        (engagement?.client_name ?? "").toLowerCase().includes(normalized)
      );
    });
  }, [invoices, filterTab, searchQuery, engagementById, today]);

  const totalInvoiced = invoices.reduce(
    (sum, item) => sum + Number(item.amount),
    0,
  );
  const totalCollected = invoices.reduce(
    (sum, item) => sum + Number(item.amount_paid),
    0,
  );
  const outstandingBalance = Math.max(0, totalInvoiced - totalCollected);
  const overdueCount = invoices.filter(isOverdue).length;

  function handleSaved(saved: EngagementInvoice) {
    setInvoices((current) => {
      const exists = current.some((item) => item.id === saved.id);
      return exists
        ? current.map((item) => (item.id === saved.id ? saved : item))
        : [saved, ...current];
    });
    setDialog(null);
    router.refresh();
  }

  function handleDeleted(invoiceId: string) {
    setInvoices((current) => current.filter((item) => item.id !== invoiceId));
    setDialog(null);
    router.refresh();
  }

  return (
    <section className="settings-page">
      <header className="service-page-header">
        <div>
          <p className="overview-eyebrow">CONSULTING BILLING</p>
          <h1>Invoices</h1>
          <p className="service-page-subtitle">
            Issue multiple invoices per engagement, track due dates, and record
            full or partial client payments.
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
            Create invoice
          </button>
        )}
      </header>

      {loadError && (
        <p className="customer-page-error" role="alert">
          {loadError}
        </p>
      )}

      {canManage && engagements.length === 0 && (
        <div className="overview-first-data" role="status">
          <strong>Create an engagement before issuing invoices.</strong>
          <p>
            Invoices are linked to client engagements so project fees and
            balances stay synchronized.
          </p>
          <div>
            <Link href="/dashboard/engagements">Create engagement</Link>
          </div>
        </div>
      )}

      <div className="service-summary-strip">
        <article className="settings-stat-box">
          <dt>Total invoiced</dt>
          <dd>{currencyFormatter.format(totalInvoiced)}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>Total collected</dt>
          <dd>{currencyFormatter.format(totalCollected)}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>Remaining balance</dt>
          <dd>{currencyFormatter.format(outstandingBalance)}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>Overdue invoices</dt>
          <dd>{overdueCount}</dd>
        </article>
      </div>

      <article className="customers-card">
        <div className="customers-toolbar appointment-toolbar">
          <div className="appointment-filter-tabs" role="tablist">
            {(
              [
                ["all", "All"],
                ["unpaid", "Unpaid"],
                ["partially_paid", "Partial"],
                ["paid", "Paid"],
                ["overdue", "Overdue"],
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
              aria-label="Search invoices"
              onChange={(event) => setSearchQuery(event.currentTarget.value)}
              placeholder="Search invoice #, title, or client..."
              type="search"
              value={searchQuery}
            />
          </label>
        </div>

        {filteredInvoices.length === 0 ? (
          <div className="service-empty-state">
            <h2>
              {invoices.length === 0
                ? "No invoices issued yet"
                : "No invoices match your filters"}
            </h2>
            <p>
              {invoices.length === 0
                ? "Create your first engagement invoice to track client payments and due dates."
                : "Try switching tabs or clearing your search."}
            </p>
          </div>
        ) : (
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Engagement &amp; Client</th>
                  <th>Due date</th>
                  <th>Amount</th>
                  <th>Paid / Balance</th>
                  <th>Status</th>
                  {canManage && <th className="team-actions-col">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filteredInvoices.map((invoice) => {
                  const engagement = engagementById.get(invoice.engagement_id);
                  const overdue = isOverdue(invoice);
                  const balance = Math.max(
                    0,
                    Number(invoice.amount) - Number(invoice.amount_paid),
                  );

                  return (
                    <tr key={invoice.id}>
                      <td>
                        <div className="service-name-cell">
                          <strong>{invoice.invoice_number}</strong>
                          <small>{invoice.title}</small>
                        </div>
                      </td>
                      <td>
                        <div className="service-name-cell">
                          <strong>{engagement?.title ?? "Engagement"}</strong>
                          <small>
                            {engagement?.client_name ?? ""}
                            {engagement
                              ? ` · Project fee ${currencyFormatter.format(Number(engagement.fee_amount))}`
                              : ""}
                          </small>
                        </div>
                      </td>
                      <td className="team-date-cell">
                        <span className={overdue ? "consulting-overdue-text" : ""}>
                          {formatDate(invoice.due_date)}
                        </span>
                        {overdue && (
                          <small className="consulting-overdue-text">
                            {" "}
                            · Overdue
                          </small>
                        )}
                      </td>
                      <td className="service-price-cell">
                        {currencyFormatter.format(Number(invoice.amount))}
                      </td>
                      <td>
                        <div className="service-name-cell">
                          <strong>
                            {currencyFormatter.format(
                              Number(invoice.amount_paid),
                            )}
                          </strong>
                          <small>
                            Balance {currencyFormatter.format(balance)}
                          </small>
                        </div>
                      </td>
                      <td>
                        <span
                          className={`appointment-status-pill ${
                            invoice.status === "paid"
                              ? "status-completed"
                              : overdue
                                ? "status-cancelled"
                                : "status-pending"
                          }`}
                        >
                          {overdue ? "Overdue" : statusLabels[invoice.status]}
                        </span>
                      </td>
                      {canManage && (
                        <td className="team-actions-col team-invite-actions">
                          <button
                            className="settings-copy-button"
                            onClick={() =>
                              setDialog({ mode: "payment", invoice })
                            }
                            type="button"
                          >
                            Record payment
                          </button>
                          <button
                            className="settings-copy-button"
                            onClick={() =>
                              setDialog({ mode: "edit", invoice })
                            }
                            type="button"
                          >
                            Edit
                          </button>
                          <button
                            className="customer-secondary-button team-remove-button"
                            onClick={() =>
                              setDialog({ mode: "delete", invoice })
                            }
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
        <InvoiceDialogModal
          dialog={dialog}
          engagements={engagements}
          onClose={() => setDialog(null)}
          onDeleted={handleDeleted}
          onSaved={handleSaved}
        />
      )}
    </section>
  );
}

function InvoiceDialogModal({
  dialog,
  engagements,
  onClose,
  onSaved,
  onDeleted,
}: {
  dialog: Exclude<InvoiceDialog, null>;
  engagements: EngagementSummary[];
  onClose: () => void;
  onSaved: (invoice: EngagementInvoice) => void;
  onDeleted: (invoiceId: string) => void;
}) {
  const isEditing = dialog.mode === "edit";
  const isPayment = dialog.mode === "payment";
  const isDeleting = dialog.mode === "delete";
  const existing = "invoice" in dialog ? dialog.invoice : null;

  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitLock = useRef(false);
  const [error, setError] = useState("");
  const today = todayIsoDate();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitLock.current) return;

    submitLock.current = true;
    setIsSubmitting(true);
    setError("");

    try {
      const formData = new FormData(event.currentTarget);
      let response: InvoiceActionResult;
      if (isPayment && existing) {
        response = await recordInvoicePaymentAction(existing.id, formData);
      } else {
        response = await saveEngagementInvoiceAction(
          isEditing && existing ? existing.id : null,
          formData,
        );
      }

      if (!response.success) {
        setError(response.message);
        return;
      }
      if (response.invoice) {
        onSaved(response.invoice);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not save invoice.",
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
      const response = await deleteEngagementInvoiceAction(existing.id);
      if (!response.success) {
        setError(response.message);
        return;
      }
      onDeleted(existing.id);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not delete invoice.",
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
        aria-labelledby="invoice-dialog-title"
        aria-modal="true"
        className="customer-dialog"
        role="dialog"
      >
        <div className="customer-dialog-heading">
          <div>
            <p className="overview-eyebrow">
              {isDeleting
                ? "DELETE INVOICE"
                : isPayment
                  ? existing?.invoice_number
                  : isEditing
                    ? "EDIT INVOICE"
                    : "NEW INVOICE"}
            </p>
            <h2 id="invoice-dialog-title">
              {isDeleting
                ? "Delete invoice?"
                : isPayment
                  ? "Record invoice payment"
                  : isEditing
                    ? existing?.invoice_number
                    : "Create invoice"}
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
              Delete invoice <strong>{existing.invoice_number}</strong> (
              {existing.title})? This will also recalculate the engagement&apos;s
              total paid balance.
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
                {isSubmitting ? "Deleting..." : "Delete invoice"}
              </button>
            </div>
          </div>
        ) : isPayment && existing ? (
          <form className="settings-form" onSubmit={handleSubmit}>
            <p className="settings-muted-note">
              {existing.title} · Invoice amount{" "}
              {currencyFormatter.format(Number(existing.amount))}
            </p>
            <div className="form-field">
              <label htmlFor="invoice-pay-amount">
                Total amount paid (max {Number(existing.amount).toFixed(2)})
              </label>
              <input
                defaultValue={Number(existing.amount_paid).toFixed(2)}
                disabled={isSubmitting}
                id="invoice-pay-amount"
                max={Number(existing.amount)}
                min={0}
                name="amountPaid"
                required
                step="0.01"
                type="number"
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
                {isSubmitting ? "Saving..." : "Save payment"}
              </button>
            </div>
          </form>
        ) : (
          <form className="settings-form" onSubmit={handleSubmit}>
            <div className="form-field">
              <label htmlFor="inv-engagement">Engagement</label>
              <select
                defaultValue={existing?.engagement_id ?? engagements[0]?.id ?? ""}
                disabled={isSubmitting}
                id="inv-engagement"
                name="engagementId"
                required
              >
                {engagements.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.engagement_number} · {item.title} ({item.client_name})
                  </option>
                ))}
              </select>
            </div>

            <div className="service-form-row">
              <div className="form-field">
                <label htmlFor="inv-number">Invoice number</label>
                <input
                  defaultValue={existing?.invoice_number ?? ""}
                  disabled={isSubmitting}
                  id="inv-number"
                  maxLength={64}
                  minLength={2}
                  name="invoiceNumber"
                  placeholder="e.g. INV-2026-001"
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="inv-title">Milestone / title</label>
                <input
                  defaultValue={existing?.title ?? ""}
                  disabled={isSubmitting}
                  id="inv-title"
                  maxLength={140}
                  minLength={2}
                  name="title"
                  placeholder="e.g. Phase 1 Retainer"
                  required
                />
              </div>
            </div>

            <div className="service-form-row">
              <div className="form-field">
                <label htmlFor="inv-amount">Invoice amount (USD)</label>
                <input
                  defaultValue={
                    existing ? Number(existing.amount).toFixed(2) : ""
                  }
                  disabled={isSubmitting}
                  id="inv-amount"
                  min={0.01}
                  name="amount"
                  placeholder="0.00"
                  required
                  step="0.01"
                  type="number"
                />
              </div>

              <div className="form-field">
                <label htmlFor="inv-paid">Amount paid</label>
                <input
                  defaultValue={
                    existing ? Number(existing.amount_paid).toFixed(2) : "0.00"
                  }
                  disabled={isSubmitting}
                  id="inv-paid"
                  min={0}
                  name="amountPaid"
                  required
                  step="0.01"
                  type="number"
                />
              </div>
            </div>

            <div className="service-form-row">
              <div className="form-field">
                <label htmlFor="inv-issue">Issue date</label>
                <input
                  defaultValue={existing?.issue_date ?? today}
                  disabled={isSubmitting}
                  id="inv-issue"
                  name="issueDate"
                  required
                  type="date"
                />
              </div>

              <div className="form-field">
                <label htmlFor="inv-due">Due date</label>
                <input
                  defaultValue={existing?.due_date ?? today}
                  disabled={isSubmitting}
                  id="inv-due"
                  name="dueDate"
                  required
                  type="date"
                />
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="inv-notes">Notes</label>
              <textarea
                defaultValue={existing?.notes ?? ""}
                disabled={isSubmitting}
                id="inv-notes"
                maxLength={500}
                name="notes"
                placeholder="Payment terms or bank reference..."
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
                    : "Create invoice"}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
