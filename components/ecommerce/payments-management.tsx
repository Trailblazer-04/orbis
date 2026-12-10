"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  processPaymentTransactionAction,
  savePaymentGatewayConfigAction,
} from "@/app/dashboard/payments/actions";
import type {
  PaymentGatewayConfigRecord,
  PaymentGatewayProvider,
  PaymentTransactionRecord,
  PaymentTransactionStatus,
  PaymentWebhookEventRecord,
} from "@/lib/validations/ecommerce";

type PaymentsManagementProps = {
  canManage: boolean;
  loadError: string | null;
  config: PaymentGatewayConfigRecord;
  transactions: PaymentTransactionRecord[];
  webhookEvents: PaymentWebhookEventRecord[];
  razorpayConfigured: boolean;
  razorpayWebhookConfigured: boolean;
};

const statusLabels: Record<PaymentTransactionStatus, string> = {
  pending: "Pending",
  succeeded: "Succeeded",
  failed: "Failed",
  refunded: "Refunded",
  partially_refunded: "Partially Refunded",
};

function formatCurrency(value: number, currency = "INR") {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function PaymentsManagement({
  canManage,
  loadError,
  config,
  transactions,
  webhookEvents,
  razorpayConfigured,
  razorpayWebhookConfigured,
}: PaymentsManagementProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [provider, setProvider] = useState<PaymentGatewayProvider>(
    config.provider,
  );
  const [isEnabled, setIsEnabled] = useState(config.isEnabled);
  const [currency, setCurrency] = useState(config.currency);
  const [sandboxMode, setSandboxMode] = useState(config.sandboxMode);
  const [statusFilter, setStatusFilter] = useState<
    "all" | PaymentTransactionStatus
  >("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [refundTarget, setRefundTarget] =
    useState<PaymentTransactionRecord | null>(null);
  const [refundAmountInput, setRefundAmountInput] = useState("");

  const metrics = useMemo(() => {
    let collected = 0;
    let pending = 0;
    let failedCount = 0;
    let refunded = 0;

    for (const t of transactions) {
      if (
        t.status === "succeeded" ||
        t.status === "partially_refunded" ||
        t.status === "refunded"
      ) {
        collected += t.amount;
        refunded += t.refundedAmount;
      } else if (t.status === "pending") {
        pending += t.amount;
      } else if (t.status === "failed") {
        failedCount += 1;
      }
    }

    return { collected, pending, failedCount, refunded };
  }, [transactions]);

  const filteredTxns = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return transactions.filter((t) => {
      if (statusFilter !== "all" && t.status !== statusFilter) return false;
      if (!query) return true;
      return (
        t.transactionNumber.toLowerCase().includes(query) ||
        t.orderNumber.toLowerCase().includes(query) ||
        t.customerName.toLowerCase().includes(query) ||
        (t.providerReference?.toLowerCase().includes(query) ?? false)
      );
    });
  }, [searchQuery, statusFilter, transactions]);

  function handleSaveConfig(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    const formData = new FormData();
    formData.set("provider", provider);
    formData.set("isEnabled", String(isEnabled));
    formData.set("currency", currency);
    formData.set("sandboxMode", String(sandboxMode));

    startTransition(async () => {
      const result = await savePaymentGatewayConfigAction(formData);
      if (!result.success) {
        setFeedback({ type: "error", message: result.message });
        return;
      }
      setFeedback({
        type: "success",
        message: result.message ?? "Gateway settings saved.",
      });
      router.refresh();
    });
  }

  function handleTxnAction(
    txnId: string,
    action: "capture" | "fail" | "refund",
    refundAmount?: number,
  ) {
    setFeedback(null);
    startTransition(async () => {
      const result = await processPaymentTransactionAction(
        txnId,
        action,
        refundAmount,
      );
      if (!result.success) {
        setFeedback({ type: "error", message: result.message });
        return;
      }
      setRefundTarget(null);
      setFeedback({
        type: "success",
        message: result.message ?? "Transaction updated.",
      });
      router.refresh();
    });
  }

  function openRefundModal(txn: PaymentTransactionRecord) {
    const remaining = Math.max(0, txn.amount - txn.refundedAmount);
    setFeedback(null);
    setRefundTarget(txn);
    setRefundAmountInput(remaining.toFixed(2));
  }

  function handleRefundSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!refundTarget) return;
    const remaining = Math.max(
      0,
      refundTarget.amount - refundTarget.refundedAmount,
    );
    const parsedAmount = Number(refundAmountInput);
    if (
      !Number.isFinite(parsedAmount) ||
      parsedAmount <= 0 ||
      parsedAmount > remaining
    ) {
      setFeedback({
        type: "error",
        message: `Enter a refund amount between ₹0.01 and ${formatCurrency(remaining, refundTarget.currency)}.`,
      });
      return;
    }
    handleTxnAction(refundTarget.id, "refund", parsedAmount);
  }

  return (
    <div className="settings-page">
      <div className="service-page-header">
        <div>
          <p className="eyebrow">E-Commerce Payments</p>
          <h1 className="settings-title">Payments & Gateway</h1>
          <p className="settings-subtitle">
            Configure Razorpay or Sandbox checkout, track verified transactions,
            handle payment failures, and synchronize refunds across orders.
          </p>
        </div>
      </div>

      {loadError ? (
        <div className="settings-alert settings-alert-error" role="alert">
          {loadError}
        </div>
      ) : null}

      {feedback ? (
        <div
          className={`settings-alert ${
            feedback.type === "error"
              ? "settings-alert-error"
              : "settings-alert-success"
          }`}
          role="status"
        >
          {feedback.message}
        </div>
      ) : null}

      <section className="service-summary-strip" aria-label="Payment metrics">
        <article className="service-summary-card">
          <span>Gross collected</span>
          <strong>{formatCurrency(metrics.collected, config.currency)}</strong>
        </article>
        <article className="service-summary-card">
          <span>Pending verification</span>
          <strong>{formatCurrency(metrics.pending, config.currency)}</strong>
        </article>
        <article className="service-summary-card">
          <span>Failed payments</span>
          <strong>{metrics.failedCount}</strong>
        </article>
        <article className="service-summary-card">
          <span>Total refunded</span>
          <strong>{formatCurrency(metrics.refunded, config.currency)}</strong>
        </article>
      </section>

      <section className="customers-card">
        <div className="customers-card-header">
          <div>
            <h2>Gateway Configuration</h2>
            <p className="settings-card-subtitle">
              Razorpay API Keys:{" "}
              <strong>{razorpayConfigured ? "Configured" : "Not set"}</strong> ·
              Webhook Secret:{" "}
              <strong>
                {razorpayWebhookConfigured ? "Configured" : "Not set"}
              </strong>{" "}
              · Webhook Endpoint:{" "}
              <code>/api/payments/razorpay/webhook</code>
            </p>
          </div>
        </div>

        <form className="customer-form" onSubmit={handleSaveConfig}>
          <div className="customer-form-grid">
            <label className="form-field">
              <span>Payment provider</span>
              <select
                disabled={!canManage}
                onChange={(event) =>
                  setProvider(event.target.value as PaymentGatewayProvider)
                }
                value={provider}
              >
                <option value="sandbox">
                  Sandbox Test Gateway (Built-in)
                </option>
                <option value="razorpay">Razorpay Checkout & Webhooks</option>
              </select>
            </label>

            <label className="form-field">
              <span>Mode</span>
              <select
                disabled={!canManage}
                onChange={(event) =>
                  setSandboxMode(event.target.value === "true")
                }
                value={String(sandboxMode)}
              >
                <option value="true">Sandbox / Test Mode</option>
                <option value="false">Live Mode</option>
              </select>
            </label>

            <label className="form-field">
              <span>Currency</span>
              <input
                disabled={!canManage}
                maxLength={3}
                onChange={(event) =>
                  setCurrency(event.target.value.toUpperCase())
                }
                required
                type="text"
                value={currency}
              />
            </label>

            <label className="form-field">
              <span>Gateway status</span>
              <select
                disabled={!canManage}
                onChange={(event) =>
                  setIsEnabled(event.target.value === "true")
                }
                value={String(isEnabled)}
              >
                <option value="true">Enabled</option>
                <option value="false">Disabled</option>
              </select>
            </label>
          </div>

          {provider === "razorpay" && !razorpayConfigured ? (
            <p className="settings-helper-text">
              Add <code>RAZORPAY_KEY_ID</code>,{" "}
              <code>RAZORPAY_KEY_SECRET</code>, and{" "}
              <code>RAZORPAY_WEBHOOK_SECRET</code> to your environment to open
              Razorpay Checkout; otherwise checkout falls back safely to Sandbox
              verification.
            </p>
          ) : null}

          {canManage ? (
            <div className="customer-dialog-actions">
              <button
                className="customer-primary-button"
                disabled={isPending}
                type="submit"
              >
                {isPending ? "Saving..." : "Save Gateway Settings"}
              </button>
            </div>
          ) : null}
        </form>
      </section>

      <section className="customers-card">
        <div className="customers-card-header">
          <div>
            <h2>Payment Transactions</h2>
            <p className="settings-card-subtitle">
              All online checkout transactions with idempotency protection and
              automatic order synchronization.
            </p>
          </div>
          <div className="customers-filters">
            <input
              aria-label="Search transactions"
              className="customer-search-input"
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search TXN #, order #, ref..."
              type="search"
              value={searchQuery}
            />
            <select
              aria-label="Filter by status"
              className="customer-filter-select"
              onChange={(event) =>
                setStatusFilter(
                  event.target.value as "all" | PaymentTransactionStatus,
                )
              }
              value={statusFilter}
            >
              <option value="all">All statuses</option>
              <option value="pending">Pending</option>
              <option value="succeeded">Succeeded</option>
              <option value="failed">Failed</option>
              <option value="partially_refunded">Partially Refunded</option>
              <option value="refunded">Refunded</option>
            </select>
          </div>
        </div>

        {filteredTxns.length === 0 ? (
          <div className="empty-state">
            <p>No payment transactions recorded yet.</p>
          </div>
        ) : (
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Transaction #</th>
                  <th>Order & Customer</th>
                  <th>Provider & Ref</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th className="team-actions-col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredTxns.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <strong>{t.transactionNumber}</strong>
                      <div className="table-subtext">
                        {formatDateTime(t.createdAt)}
                      </div>
                    </td>
                    <td>
                      <div>{t.orderNumber}</div>
                      <div className="table-subtext">{t.customerName}</div>
                    </td>
                    <td>
                      <div>{t.provider.toUpperCase()}</div>
                      <div className="table-subtext">
                        {t.providerReference ?? "Awaiting confirmation"}
                      </div>
                      {t.failureReason ? (
                        <div className="table-subtext">{t.failureReason}</div>
                      ) : null}
                    </td>
                    <td>
                      <div>{formatCurrency(t.amount, t.currency)}</div>
                      {t.refundedAmount > 0 ? (
                        <div className="table-subtext">
                          Refunded:{" "}
                          {formatCurrency(t.refundedAmount, t.currency)}
                        </div>
                      ) : null}
                    </td>
                    <td>
                      <span
                        className={`status-badge ${
                          t.status === "succeeded"
                            ? "status-badge-success"
                            : t.status === "pending" ||
                                t.status === "partially_refunded"
                              ? "status-badge-warning"
                              : "status-badge-danger"
                        }`}
                      >
                        {statusLabels[t.status]}
                      </span>
                    </td>
                    <td className="team-actions-col">
                      {canManage ? (
                        <div className="customers-filters">
                          {t.status === "pending" ? (
                            <>
                              <button
                                className="customer-primary-button"
                                disabled={isPending}
                                onClick={() =>
                                  handleTxnAction(t.id, "capture")
                                }
                                type="button"
                              >
                                Verify Paid
                              </button>
                              <button
                                className="customer-danger-button"
                                disabled={isPending}
                                onClick={() => handleTxnAction(t.id, "fail")}
                                type="button"
                              >
                                Mark Failed
                              </button>
                            </>
                          ) : null}
                          {t.status === "succeeded" ||
                          t.status === "partially_refunded" ? (
                            <button
                              className="customer-secondary-button"
                              disabled={isPending}
                              onClick={() => openRefundModal(t)}
                              type="button"
                            >
                              Refund
                            </button>
                          ) : null}
                        </div>
                      ) : (
                        <span className="table-subtext">View only</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {webhookEvents.length > 0 ? (
        <section className="customers-card">
          <div className="customers-card-header">
            <div>
              <h2>Webhook Event Log</h2>
              <p className="settings-card-subtitle">
                Idempotent log of processed payment gateway webhook events.
              </p>
            </div>
          </div>
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Provider</th>
                  <th>Event Type</th>
                  <th>Event ID</th>
                  <th>Processed</th>
                </tr>
              </thead>
              <tbody>
                {webhookEvents.map((ev) => (
                  <tr key={ev.id}>
                    <td>{ev.provider.toUpperCase()}</td>
                    <td>{ev.eventType}</td>
                    <td>
                      <code>{ev.providerEventId}</code>
                    </td>
                    <td>{formatDateTime(ev.processedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {refundTarget ? (
        <div aria-modal="true" className="customer-modal-backdrop" role="dialog">
          <div className="customer-dialog">
            <div className="customer-dialog-header">
              <div>
                <h2>Refund {refundTarget.transactionNumber}</h2>
                <p className="settings-card-subtitle">
                  {refundTarget.orderNumber} · {refundTarget.customerName}
                </p>
              </div>
              <button
                aria-label="Close modal"
                className="customer-close-button"
                onClick={() => setRefundTarget(null)}
                type="button"
              >
                ×
              </button>
            </div>

            <form className="customer-form" onSubmit={handleRefundSubmit}>
              <div className="customer-form-grid">
                <div>
                  <span className="table-subtext">Original amount</span>
                  <div>
                    <strong>
                      {formatCurrency(
                        refundTarget.amount,
                        refundTarget.currency,
                      )}
                    </strong>
                  </div>
                </div>
                <div>
                  <span className="table-subtext">Already refunded</span>
                  <div>
                    <strong>
                      {formatCurrency(
                        refundTarget.refundedAmount,
                        refundTarget.currency,
                      )}
                    </strong>
                  </div>
                </div>
                <div>
                  <span className="table-subtext">Remaining refundable</span>
                  <div>
                    <strong>
                      {formatCurrency(
                        Math.max(
                          0,
                          refundTarget.amount - refundTarget.refundedAmount,
                        ),
                        refundTarget.currency,
                      )}
                    </strong>
                  </div>
                </div>
              </div>

              <label className="form-field">
                <span>Refund amount ({refundTarget.currency})</span>
                <input
                  max={Math.max(
                    0,
                    refundTarget.amount - refundTarget.refundedAmount,
                  )}
                  min={0.01}
                  onChange={(event) => setRefundAmountInput(event.target.value)}
                  required
                  step="0.01"
                  type="number"
                  value={refundAmountInput}
                />
              </label>

              <div className="customer-dialog-actions">
                <button
                  className="customer-secondary-button"
                  disabled={isPending}
                  onClick={() => setRefundTarget(null)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="customer-primary-button"
                  disabled={isPending}
                  type="submit"
                >
                  {isPending ? "Refunding..." : "Process Refund"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
