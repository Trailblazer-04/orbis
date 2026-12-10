"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  transitionKitchenTicketAction,
  updateKitchenTicketAction,
} from "@/app/dashboard/kitchen/actions";
import type {
  KitchenTicketPriority,
  KitchenTicketRecord,
  KitchenTicketStatus,
} from "@/lib/validations/restaurant";

type KitchenManagementProps = {
  loadError: string | null;
  tickets: KitchenTicketRecord[];
  staffNames: string[];
  embedded?: boolean;
};

type QueueFilter =
  | "active"
  | "queued"
  | "preparing"
  | "ready"
  | "served"
  | "delayed";

const priorityOrder: Record<KitchenTicketPriority, number> = {
  rush: 0,
  high: 1,
  normal: 2,
};

const priorityLabels: Record<KitchenTicketPriority, string> = {
  rush: "Rush",
  high: "High",
  normal: "Normal",
};

const statusLabels: Record<KitchenTicketStatus, string> = {
  queued: "Queued",
  preparing: "Preparing",
  ready: "Ready to Serve",
  served: "Served",
  cancelled: "Cancelled",
};

function getElapsedMinutes(ticket: KitchenTicketRecord, nowMs: number) {
  const startMs = new Date(ticket.queuedAt).getTime();
  const endMs =
    ticket.status === "served" && ticket.servedAt
      ? new Date(ticket.servedAt).getTime()
      : ticket.status === "ready" && ticket.readyAt
        ? new Date(ticket.readyAt).getTime()
        : nowMs;
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    return 0;
  }
  return Math.max(0, Math.round((endMs - startMs) / 60_000));
}

export function KitchenManagement({
  loadError,
  tickets,
  staffNames,
  embedded = false,
}: KitchenManagementProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [queueFilter, setQueueFilter] = useState<QueueFilter>("active");
  const [priorityFilter, setPriorityFilter] = useState<
    "all" | KitchenTicketPriority
  >("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [editingTicket, setEditingTicket] =
    useState<KitchenTicketRecord | null>(null);
  const [editPriority, setEditPriority] =
    useState<KitchenTicketPriority>("normal");
  const [editStation, setEditStation] = useState("");
  const [editTableOrChannel, setEditTableOrChannel] = useState("");
  const [editTargetMinutes, setEditTargetMinutes] = useState("15");
  const [editAssignedCook, setEditAssignedCook] = useState("");
  const [editNotes, setEditNotes] = useState("");

  useEffect(() => {
    const interval = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(interval);
  }, []);

  const enrichedTickets = useMemo(() => {
    return tickets
      .map((ticket) => {
        const elapsedMinutes = getElapsedMinutes(ticket, nowMs);
        const isActive =
          ticket.status === "queued" || ticket.status === "preparing";
        const isDelayed =
          isActive && elapsedMinutes > ticket.targetPrepMinutes;
        return {
          ...ticket,
          elapsedMinutes,
          delayMinutes: isDelayed
            ? elapsedMinutes - ticket.targetPrepMinutes
            : 0,
          isDelayed,
        };
      })
      .sort((a, b) => {
        const pDiff = priorityOrder[a.priority] - priorityOrder[b.priority];
        if (pDiff !== 0) {
          return pDiff;
        }
        return a.queuedAt.localeCompare(b.queuedAt);
      });
  }, [nowMs, tickets]);

  const metrics = useMemo(() => {
    let queued = 0;
    let preparing = 0;
    let ready = 0;
    let delayed = 0;
    let prepTotal = 0;
    let prepCount = 0;

    for (const t of enrichedTickets) {
      if (t.status === "queued") queued += 1;
      if (t.status === "preparing") preparing += 1;
      if (t.status === "ready") ready += 1;
      if (t.isDelayed) delayed += 1;
      if ((t.status === "ready" || t.status === "served") && t.readyAt) {
        const mins = Math.max(
          1,
          Math.round(
            (new Date(t.readyAt).getTime() - new Date(t.queuedAt).getTime()) /
              60_000,
          ),
        );
        prepTotal += mins;
        prepCount += 1;
      }
    }

    return {
      queued,
      preparing,
      ready,
      delayed,
      avgPrepMinutes: prepCount > 0 ? Math.round(prepTotal / prepCount) : 0,
    };
  }, [enrichedTickets]);

  const filteredTickets = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return enrichedTickets.filter((ticket) => {
      if (queueFilter === "active") {
        if (
          ticket.status !== "queued" &&
          ticket.status !== "preparing" &&
          ticket.status !== "ready"
        ) {
          return false;
        }
      } else if (queueFilter === "delayed") {
        if (!ticket.isDelayed) {
          return false;
        }
      } else if (ticket.status !== queueFilter) {
        return false;
      }

      if (priorityFilter !== "all" && ticket.priority !== priorityFilter) {
        return false;
      }

      if (!query) {
        return true;
      }

      return (
        ticket.orderNumber.toLowerCase().includes(query) ||
        ticket.customerName.toLowerCase().includes(query) ||
        (ticket.tableOrChannel?.toLowerCase().includes(query) ?? false) ||
        (ticket.station?.toLowerCase().includes(query) ?? false) ||
        ticket.items.some((item) =>
          item.productName.toLowerCase().includes(query),
        )
      );
    });
  }, [enrichedTickets, priorityFilter, queueFilter, searchQuery]);

  function openEditModal(ticket: KitchenTicketRecord) {
    setFeedback(null);
    setEditingTicket(ticket);
    setEditPriority(ticket.priority);
    setEditStation(ticket.station ?? "");
    setEditTableOrChannel(ticket.tableOrChannel ?? "");
    setEditTargetMinutes(String(ticket.targetPrepMinutes));
    setEditAssignedCook(ticket.assignedCook ?? "");
    setEditNotes(ticket.kitchenNotes ?? "");
  }

  function handleTransition(ticketId: string, nextStatus: KitchenTicketStatus) {
    setFeedback(null);
    startTransition(async () => {
      const result = await transitionKitchenTicketAction(ticketId, nextStatus);
      if (!result.success) {
        setFeedback({ type: "error", message: result.message });
        return;
      }
      setFeedback({
        type: "success",
        message: result.message ?? "Kitchen ticket updated.",
      });
      router.refresh();
    });
  }

  function handleSaveEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingTicket) {
      return;
    }

    const formData = new FormData();
    formData.set("ticketId", editingTicket.id);
    formData.set("priority", editPriority);
    formData.set("station", editStation);
    formData.set("tableOrChannel", editTableOrChannel);
    formData.set("targetPrepMinutes", editTargetMinutes);
    formData.set("assignedCook", editAssignedCook);
    formData.set("kitchenNotes", editNotes);

    startTransition(async () => {
      const result = await updateKitchenTicketAction(formData);
      if (!result.success) {
        setFeedback({ type: "error", message: result.message });
        return;
      }
      setEditingTicket(null);
      setFeedback({
        type: "success",
        message: result.message ?? "Ticket details updated.",
      });
      router.refresh();
    });
  }

  return (
    <div className={embedded ? "kitchen-embedded-wrap" : "settings-page"}>
      {!embedded && (
        <div className="service-page-header">
          <div>
            <p className="eyebrow">Restaurant Kitchen Display</p>
            <h1 className="settings-title">Kitchen &amp; Order Management</h1>
            <p className="settings-subtitle">
              Track live customer orders from placement through preparation,
              ready-to-serve, and completion with priority routing and delay
              alerts.
            </p>
          </div>
          <div className="customers-filters">
            <Link className="customer-secondary-button" href="/dashboard/orders">
              + Place New Order
            </Link>
          </div>
        </div>
      )}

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

      <section className="service-summary-strip" aria-label="Kitchen metrics">
        <article className="service-summary-card">
          <span>Queued orders</span>
          <strong>{metrics.queued}</strong>
        </article>
        <article className="service-summary-card">
          <span>In preparation</span>
          <strong>{metrics.preparing}</strong>
        </article>
        <article className="service-summary-card">
          <span>Ready to serve</span>
          <strong>{metrics.ready}</strong>
        </article>
        <article className="service-summary-card">
          <span>Delayed tickets</span>
          <strong>
            {metrics.delayed}{" "}
            {metrics.avgPrepMinutes > 0
              ? `(Avg ${metrics.avgPrepMinutes}m)`
              : ""}
          </strong>
        </article>
      </section>

      <section className="customers-card">
        <div className="customers-card-header">
          <div className="customers-filters" role="tablist">
            {(
              [
                ["active", "Active Queue"],
                ["queued", `Queued (${metrics.queued})`],
                ["preparing", `Preparing (${metrics.preparing})`],
                ["ready", `Ready (${metrics.ready})`],
                ["delayed", `Delayed (${metrics.delayed})`],
                ["served", "Served"],
              ] as [QueueFilter, string][]
            ).map(([key, label]) => (
              <button
                aria-selected={queueFilter === key}
                className={
                  queueFilter === key
                    ? "customer-primary-button"
                    : "customer-secondary-button"
                }
                key={key}
                onClick={() => setQueueFilter(key)}
                role="tab"
                type="button"
              >
                {label}
              </button>
            ))}
          </div>

          <div className="customers-filters">
            <input
              aria-label="Search kitchen tickets"
              className="customer-search-input"
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search order #, table, dish..."
              type="search"
              value={searchQuery}
            />
            <select
              aria-label="Filter by priority"
              className="customer-filter-select"
              onChange={(event) =>
                setPriorityFilter(
                  event.target.value as "all" | KitchenTicketPriority,
                )
              }
              value={priorityFilter}
            >
              <option value="all">All priorities</option>
              <option value="rush">Rush only</option>
              <option value="high">High priority</option>
              <option value="normal">Normal</option>
            </select>
          </div>
        </div>

        {filteredTickets.length === 0 ? (
          <div className="empty-state">
            <p>
              No kitchen tickets match this view. New orders placed in Orders
              appear here automatically.
            </p>
          </div>
        ) : (
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Ticket & Priority</th>
                  <th>Dishes</th>
                  <th>Station / Table</th>
                  <th>Prep Timer</th>
                  <th>Status</th>
                  <th className="team-actions-col">Kitchen Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredTickets.map((ticket) => (
                  <tr key={ticket.id}>
                    <td>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "0.45rem",
                          flexWrap: "wrap",
                        }}
                      >
                        <strong>{ticket.orderNumber}</strong>
                        <span
                          className={`status-badge ${
                            ticket.priority === "rush"
                              ? "status-badge-danger"
                              : ticket.priority === "high"
                                ? "status-badge-warning"
                                : "status-badge-neutral"
                          }`}
                        >
                          {priorityLabels[ticket.priority]}
                        </span>
                      </div>
                      <div className="table-subtext">{ticket.customerName}</div>
                    </td>
                    <td>
                      {ticket.items.length === 0 ? (
                        <span className="table-subtext">No items</span>
                      ) : (
                        <ul style={{ margin: 0, paddingLeft: "1rem" }}>
                          {ticket.items.map((item) => (
                            <li key={item.id}>
                              <strong>{item.quantity}×</strong> {item.productName}
                              {item.isLowStock ? (
                                <span className="table-subtext">
                                  {" "}
                                  (Low stock: {item.availableStock})
                                </span>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                      )}
                      {ticket.kitchenNotes ? (
                        <div className="table-subtext">
                          Note: {ticket.kitchenNotes}
                        </div>
                      ) : null}
                    </td>
                    <td>
                      <div>{ticket.tableOrChannel ?? "Counter / Dine-in"}</div>
                      <div className="table-subtext">
                        {ticket.station ?? "Main Kitchen"}
                        {ticket.assignedCook ? ` · ${ticket.assignedCook}` : ""}
                      </div>
                    </td>
                    <td>
                      <div>
                        <strong>{ticket.elapsedMinutes}m</strong> /{" "}
                        {ticket.targetPrepMinutes}m target
                      </div>
                      {ticket.isDelayed ? (
                        <span className="status-badge status-badge-danger">
                          Delayed +{ticket.delayMinutes}m
                        </span>
                      ) : null}
                    </td>
                    <td>
                      <span
                        className={`status-badge ${
                          ticket.status === "served" ||
                          ticket.status === "ready"
                            ? "status-badge-success"
                            : ticket.status === "preparing"
                              ? "status-badge-warning"
                              : ticket.status === "cancelled"
                                ? "status-badge-danger"
                                : "status-badge-neutral"
                        }`}
                      >
                        {statusLabels[ticket.status]}
                      </span>
                    </td>
                    <td className="team-actions-col">
                      <div className="customers-filters">
                        {ticket.status === "queued" ? (
                          <button
                            className="customer-primary-button"
                            disabled={isPending}
                            onClick={() =>
                              handleTransition(ticket.id, "preparing")
                            }
                            type="button"
                          >
                            Start Prep
                          </button>
                        ) : null}
                        {ticket.status === "preparing" ? (
                          <button
                            className="customer-primary-button"
                            disabled={isPending}
                            onClick={() => handleTransition(ticket.id, "ready")}
                            type="button"
                          >
                            Mark Ready
                          </button>
                        ) : null}
                        {ticket.status === "ready" ? (
                          <button
                            className="customer-primary-button"
                            disabled={isPending}
                            onClick={() =>
                              handleTransition(ticket.id, "served")
                            }
                            type="button"
                          >
                            Mark Served
                          </button>
                        ) : null}
                        {ticket.status !== "served" &&
                        ticket.status !== "cancelled" ? (
                          <button
                            className="customer-secondary-button"
                            disabled={isPending}
                            onClick={() => openEditModal(ticket)}
                            type="button"
                          >
                            Details
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editingTicket ? (
        <div aria-modal="true" className="customer-modal-backdrop" role="dialog">
          <div className="customer-dialog">
            <div className="customer-dialog-header">
              <div>
                <h2>Kitchen Ticket · {editingTicket.orderNumber}</h2>
                <p className="settings-card-subtitle">
                  Update priority, prep station, cook assignment, and notes.
                </p>
              </div>
              <button
                aria-label="Close modal"
                className="customer-close-button"
                onClick={() => setEditingTicket(null)}
                type="button"
              >
                ×
              </button>
            </div>

            <form className="customer-form" onSubmit={handleSaveEdit}>
              <div className="customer-form-grid">
                <label className="form-field">
                  <span>Priority</span>
                  <select
                    onChange={(event) =>
                      setEditPriority(
                        event.target.value as KitchenTicketPriority,
                      )
                    }
                    value={editPriority}
                  >
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                    <option value="rush">Rush (Top of Queue)</option>
                  </select>
                </label>

                <label className="form-field">
                  <span>Target prep time (minutes)</span>
                  <input
                    max={240}
                    min={1}
                    onChange={(event) =>
                      setEditTargetMinutes(event.target.value)
                    }
                    required
                    type="number"
                    value={editTargetMinutes}
                  />
                </label>
              </div>

              <div className="customer-form-grid">
                <label className="form-field">
                  <span>Table or channel</span>
                  <input
                    onChange={(event) =>
                      setEditTableOrChannel(event.target.value)
                    }
                    placeholder="Table 4, Takeout, Delivery..."
                    type="text"
                    value={editTableOrChannel}
                  />
                </label>
                <label className="form-field">
                  <span>Kitchen station</span>
                  <input
                    onChange={(event) => setEditStation(event.target.value)}
                    placeholder="Main Kitchen, Grill, Pastry..."
                    type="text"
                    value={editStation}
                  />
                </label>
              </div>

              <label className="form-field">
                <span>Assigned cook</span>
                <input
                  list="kitchen-staff-suggestions"
                  onChange={(event) => setEditAssignedCook(event.target.value)}
                  placeholder="Chef / line cook name"
                  type="text"
                  value={editAssignedCook}
                />
                <datalist id="kitchen-staff-suggestions">
                  {staffNames.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </label>

              <label className="form-field">
                <span>Kitchen notes</span>
                <textarea
                  onChange={(event) => setEditNotes(event.target.value)}
                  placeholder="Allergies, spice level, plating instructions..."
                  rows={3}
                  value={editNotes}
                />
              </label>

              <div className="customer-dialog-actions">
                <button
                  className="customer-secondary-button"
                  disabled={isPending}
                  onClick={() => setEditingTicket(null)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="customer-primary-button"
                  disabled={isPending}
                  type="submit"
                >
                  {isPending ? "Saving..." : "Save Ticket"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
