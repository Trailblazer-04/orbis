"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  createTableReservationAction,
  deleteDiningTableAction,
  saveDiningTableAction,
  transitionTableReservationAction,
  updateDiningTableStatusAction,
} from "@/app/dashboard/tables/actions";
import type {
  DiningTableRecord,
  DiningTableStatus,
  ReservationStatus,
  TableReservationRecord,
} from "@/lib/validations/restaurant";

type CustomerOption = {
  id: string;
  name: string;
  phone: string | null;
};

type ActiveOrderOption = {
  id: string;
  orderNumber: string;
  customerName: string;
};

type TableManagementProps = {
  canManageTables: boolean;
  loadError: string | null;
  tables: DiningTableRecord[];
  reservations: TableReservationRecord[];
  customers: CustomerOption[];
  activeOrders: ActiveOrderOption[];
};

const tableStatusLabels: Record<DiningTableStatus, string> = {
  available: "Available",
  occupied: "Occupied",
  reserved: "Reserved",
  cleaning: "Cleaning",
};

const reservationStatusLabels: Record<ReservationStatus, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  seated: "Seated",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No-Show",
};

function formatTime(timeStr: string) {
  return timeStr.slice(0, 5);
}

function formatDate(dateStr: string) {
  const date = new Date(`${dateStr.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) {
    return dateStr;
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function TableManagement({
  canManageTables,
  loadError,
  tables,
  reservations,
  customers,
  activeOrders,
}: TableManagementProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const currentHHMM = new Date().toTimeString().slice(0, 5);

  const [dateFilter, setDateFilter] = useState<"today" | "upcoming" | "all">(
    "today",
  );
  const [statusFilter, setStatusFilter] = useState<"all" | ReservationStatus>(
    "all",
  );
  const [searchQuery, setSearchQuery] = useState("");

  const [tableModal, setTableModal] = useState<{
    open: boolean;
    editing: DiningTableRecord | null;
  }>({ open: false, editing: null });
  const [tNumber, setTNumber] = useState("");
  const [tSection, setTSection] = useState("Main Dining");
  const [tCapacity, setTCapacity] = useState("4");
  const [tStatus, setTStatus] = useState<DiningTableStatus>("available");
  const [tNotes, setTNotes] = useState("");

  const [resModal, setResModal] = useState<{
    open: boolean;
    isWalkIn: boolean;
  }>({ open: false, isWalkIn: false });
  const [rTableId, setRTableId] = useState("");
  const [rCustomerId, setRCustomerId] = useState("");
  const [rGuestName, setRGuestName] = useState("");
  const [rGuestPhone, setRGuestPhone] = useState("");
  const [rPartySize, setRPartySize] = useState("2");
  const [rDate, setRDate] = useState(today);
  const [rTime, setRTime] = useState("19:00");
  const [rDuration, setRDuration] = useState("90");
  const [rOrderId, setROrderId] = useState("");
  const [rNotes, setRNotes] = useState("");

  const seatedByTableId = useMemo(() => {
    const map = new Map<string, TableReservationRecord>();
    for (const res of reservations) {
      if (res.status === "seated" && res.tableId) {
        map.set(res.tableId, res);
      }
    }
    return map;
  }, [reservations]);

  const sections = useMemo(() => {
    const grouped = new Map<string, DiningTableRecord[]>();
    for (const table of tables) {
      const list = grouped.get(table.section) ?? [];
      list.push(table);
      grouped.set(table.section, list);
    }
    return Array.from(grouped.entries());
  }, [tables]);

  const metrics = useMemo(() => {
    const availableCount = tables.filter((t) => t.status === "available").length;
    const occupiedCount = tables.filter((t) => t.status === "occupied").length;
    const totalSeats = tables.reduce((s, t) => s + t.capacity, 0);
    const seatedGuests = reservations
      .filter((r) => r.status === "seated")
      .reduce((s, r) => s + r.partySize, 0);
    const todaysReservations = reservations.filter(
      (r) =>
        r.reservationDate === today &&
        (r.status === "pending" ||
          r.status === "confirmed" ||
          r.status === "seated"),
    ).length;
    const occupancyPct =
      tables.length > 0 ? Math.round((occupiedCount / tables.length) * 100) : 0;

    return {
      availableCount,
      occupiedCount,
      totalTables: tables.length,
      occupancyPct,
      todaysReservations,
      seatedGuests,
      totalSeats,
    };
  }, [reservations, tables, today]);

  const filteredReservations = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return reservations.filter((res) => {
      if (dateFilter === "today" && res.reservationDate !== today) {
        return false;
      }
      if (dateFilter === "upcoming" && res.reservationDate < today) {
        return false;
      }
      if (statusFilter !== "all" && res.status !== statusFilter) {
        return false;
      }
      if (!query) {
        return true;
      }
      return (
        res.guestName.toLowerCase().includes(query) ||
        (res.guestPhone?.toLowerCase().includes(query) ?? false) ||
        (res.tableNumber?.toLowerCase().includes(query) ?? false) ||
        (res.orderNumber?.toLowerCase().includes(query) ?? false)
      );
    });
  }, [dateFilter, reservations, searchQuery, statusFilter, today]);

  function openTableModal(editing: DiningTableRecord | null) {
    setFeedback(null);
    setTableModal({ open: true, editing });
    setTNumber(editing?.tableNumber ?? "");
    setTSection(editing?.section ?? "Main Dining");
    setTCapacity(editing ? String(editing.capacity) : "4");
    setTStatus(editing?.status ?? "available");
    setTNotes(editing?.notes ?? "");
  }

  function openReservationModal(isWalkIn: boolean, preselectedTableId = "") {
    setFeedback(null);
    setResModal({ open: true, isWalkIn });
    setRTableId(preselectedTableId);
    setRCustomerId("");
    setRGuestName("");
    setRGuestPhone("");
    setRPartySize("2");
    setRDate(today);
    setRTime(isWalkIn ? currentHHMM : "19:00");
    setRDuration("90");
    setROrderId("");
    setRNotes("");
  }

  function handleSaveTable(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData();
    if (tableModal.editing) {
      formData.set("tableId", tableModal.editing.id);
    }
    formData.set("tableNumber", tNumber);
    formData.set("section", tSection);
    formData.set("capacity", tCapacity);
    formData.set("status", tStatus);
    formData.set("notes", tNotes);

    startTransition(async () => {
      const result = await saveDiningTableAction(formData);
      if (!result.success) {
        setFeedback({ type: "error", message: result.message });
        return;
      }
      setTableModal({ open: false, editing: null });
      setFeedback({
        type: "success",
        message: result.message ?? "Table saved.",
      });
      router.refresh();
    });
  }

  function handleTableStatusChange(
    tableId: string,
    nextStatus: DiningTableStatus,
  ) {
    setFeedback(null);
    startTransition(async () => {
      const result = await updateDiningTableStatusAction(tableId, nextStatus);
      if (!result.success) {
        setFeedback({ type: "error", message: result.message });
        return;
      }
      setFeedback({
        type: "success",
        message: result.message ?? "Table updated.",
      });
      router.refresh();
    });
  }

  function handleDeleteTable(tableId: string) {
    setFeedback(null);
    startTransition(async () => {
      const result = await deleteDiningTableAction(tableId);
      if (!result.success) {
        setFeedback({ type: "error", message: result.message });
        return;
      }
      setFeedback({
        type: "success",
        message: result.message ?? "Table removed.",
      });
      router.refresh();
    });
  }

  function handleCreateReservation(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData();
    formData.set("tableId", rTableId);
    formData.set("customerId", rCustomerId);
    formData.set("guestName", rGuestName);
    formData.set("guestPhone", rGuestPhone);
    formData.set("partySize", rPartySize);
    formData.set("reservationDate", rDate);
    formData.set("startTime", rTime);
    formData.set("durationMinutes", rDuration);
    formData.set("isWalkIn", String(resModal.isWalkIn));
    formData.set("seatNow", String(resModal.isWalkIn && Boolean(rTableId)));
    formData.set("orderId", rOrderId);
    formData.set("notes", rNotes);

    startTransition(async () => {
      const result = await createTableReservationAction(formData);
      if (!result.success) {
        setFeedback({ type: "error", message: result.message });
        return;
      }
      setResModal({ open: false, isWalkIn: false });
      setFeedback({
        type: "success",
        message: result.message ?? "Reservation saved.",
      });
      router.refresh();
    });
  }

  function handleTransitionReservation(
    reservationId: string,
    nextStatus: ReservationStatus,
  ) {
    setFeedback(null);
    startTransition(async () => {
      const result = await transitionTableReservationAction(
        reservationId,
        nextStatus,
      );
      if (!result.success) {
        setFeedback({ type: "error", message: result.message });
        return;
      }
      setFeedback({
        type: "success",
        message: result.message ?? "Reservation updated.",
      });
      router.refresh();
    });
  }

  return (
    <div className="settings-page">
      <div className="service-page-header">
        <div>
          <p className="eyebrow">Restaurant Floor Operations</p>
          <h1 className="settings-title">Tables & Reservations</h1>
          <p className="settings-subtitle">
            Manage dining floor layout, live table occupancy, walk-ins, and
            conflict-free reservations synced with Kitchen & Orders.
          </p>
        </div>
        <div className="customers-filters">
          <button
            className="customer-secondary-button"
            onClick={() => openReservationModal(true)}
            type="button"
          >
            + Seat Walk-In
          </button>
          <button
            className="customer-primary-button"
            onClick={() => openReservationModal(false)}
            type="button"
          >
            + New Reservation
          </button>
          {canManageTables ? (
            <button
              className="customer-secondary-button"
              onClick={() => openTableModal(null)}
              type="button"
            >
              + Add Table
            </button>
          ) : null}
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

      <section
        className="service-summary-strip"
        aria-label="Table occupancy metrics"
      >
        <article className="service-summary-card">
          <span>Available tables</span>
          <strong>
            {metrics.availableCount} / {metrics.totalTables}
          </strong>
        </article>
        <article className="service-summary-card">
          <span>Occupied tables</span>
          <strong>
            {metrics.occupiedCount} ({metrics.occupancyPct}%)
          </strong>
        </article>
        <article className="service-summary-card">
          <span>Today&apos;s bookings</span>
          <strong>{metrics.todaysReservations}</strong>
        </article>
        <article className="service-summary-card">
          <span>Seated guests</span>
          <strong>
            {metrics.seatedGuests} / {metrics.totalSeats} seats
          </strong>
        </article>
      </section>

      <section className="customers-card">
        <div className="customers-card-header">
          <div>
            <h2>Visual Table Layout</h2>
            <p className="settings-card-subtitle">
              Live floor status grouped by dining section.
            </p>
          </div>
        </div>

        {tables.length === 0 ? (
          <div className="empty-state">
            <p>
              No dining tables configured yet. Add your first table to start
              managing floor occupancy and reservations.
            </p>
          </div>
        ) : (
          <div style={{ display: "grid", gap: "1.25rem" }}>
            {sections.map(([sectionName, sectionTables]) => (
              <div key={sectionName}>
                <h3 style={{ margin: "0 0 0.75rem 0", fontSize: "0.95rem" }}>
                  {sectionName}
                </h3>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns:
                      "repeat(auto-fill, minmax(220px, 1fr))",
                    gap: "0.85rem",
                  }}
                >
                  {sectionTables.map((table) => {
                    const activeSeating = seatedByTableId.get(table.id);
                    return (
                      <div
                        className="service-summary-card"
                        key={table.id}
                        style={{
                          display: "grid",
                          gap: "0.55rem",
                          padding: "1rem",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                          }}
                        >
                          <strong>Table {table.tableNumber}</strong>
                          <span
                            className={`status-badge ${
                              table.status === "available"
                                ? "status-badge-success"
                                : table.status === "occupied"
                                  ? "status-badge-danger"
                                  : table.status === "cleaning"
                                    ? "status-badge-warning"
                                    : "status-badge-neutral"
                            }`}
                          >
                            {tableStatusLabels[table.status]}
                          </span>
                        </div>
                        <div className="table-subtext">
                          {table.capacity} seats
                          {table.currentOrderNumber
                            ? ` · Order ${table.currentOrderNumber}`
                            : ""}
                        </div>
                        {activeSeating ? (
                          <div className="table-subtext">
                            Seated: {activeSeating.guestName} (
                            {activeSeating.partySize}p)
                          </div>
                        ) : null}
                        <div
                          className="customers-filters"
                          style={{ marginTop: "0.25rem" }}
                        >
                          {table.status === "available" ? (
                            <button
                              className="customer-primary-button"
                              disabled={isPending}
                              onClick={() =>
                                openReservationModal(true, table.id)
                              }
                              type="button"
                            >
                              Seat Walk-In
                            </button>
                          ) : null}
                          {table.status === "occupied" ? (
                            <button
                              className="customer-secondary-button"
                              disabled={isPending}
                              onClick={() =>
                                handleTableStatusChange(table.id, "cleaning")
                              }
                              type="button"
                            >
                              Clear → Cleaning
                            </button>
                          ) : null}
                          {table.status === "cleaning" ||
                          table.status === "reserved" ? (
                            <button
                              className="customer-secondary-button"
                              disabled={isPending}
                              onClick={() =>
                                handleTableStatusChange(table.id, "available")
                              }
                              type="button"
                            >
                              Mark Available
                            </button>
                          ) : null}
                          {canManageTables ? (
                            <button
                              className="customer-secondary-button"
                              disabled={isPending}
                              onClick={() => openTableModal(table)}
                              type="button"
                            >
                              Edit
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="customers-card">
        <div className="customers-card-header">
          <div>
            <h2>Reservations & Walk-Ins</h2>
            <p className="settings-card-subtitle">
              Double bookings on the same table and time slot are blocked
              automatically.
            </p>
          </div>
          <div className="customers-filters">
            <input
              aria-label="Search reservations"
              className="customer-search-input"
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search guest, phone, table, order..."
              type="search"
              value={searchQuery}
            />
            <select
              aria-label="Filter by date"
              className="customer-filter-select"
              onChange={(event) =>
                setDateFilter(event.target.value as "today" | "upcoming" | "all")
              }
              value={dateFilter}
            >
              <option value="today">Today</option>
              <option value="upcoming">Today & upcoming</option>
              <option value="all">All dates</option>
            </select>
            <select
              aria-label="Filter by status"
              className="customer-filter-select"
              onChange={(event) =>
                setStatusFilter(
                  event.target.value as "all" | ReservationStatus,
                )
              }
              value={statusFilter}
            >
              <option value="all">All statuses</option>
              <option value="confirmed">Confirmed</option>
              <option value="seated">Seated</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
              <option value="no_show">No-Show</option>
            </select>
          </div>
        </div>

        {filteredReservations.length === 0 ? (
          <div className="empty-state">
            <p>No reservations or walk-ins match the selected filters.</p>
          </div>
        ) : (
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Date & Time</th>
                  <th>Guest</th>
                  <th>Party</th>
                  <th>Table</th>
                  <th>Order</th>
                  <th>Status</th>
                  <th className="team-actions-col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredReservations.map((res) => (
                  <tr key={res.id}>
                    <td>
                      <strong>{formatDate(res.reservationDate)}</strong>
                      <div className="table-subtext">
                        {formatTime(res.startTime)} · {res.durationMinutes}m
                        {res.isWalkIn ? " · Walk-in" : ""}
                      </div>
                    </td>
                    <td>
                      <div>{res.guestName}</div>
                      {res.guestPhone ? (
                        <div className="table-subtext">{res.guestPhone}</div>
                      ) : null}
                    </td>
                    <td>{res.partySize} guests</td>
                    <td>
                      {res.tableNumber ? `Table ${res.tableNumber}` : "Unassigned"}
                    </td>
                    <td>{res.orderNumber ?? "—"}</td>
                    <td>
                      <span
                        className={`status-badge ${
                          res.status === "seated" || res.status === "completed"
                            ? "status-badge-success"
                            : res.status === "confirmed" ||
                                res.status === "pending"
                              ? "status-badge-warning"
                              : "status-badge-danger"
                        }`}
                      >
                        {reservationStatusLabels[res.status]}
                      </span>
                    </td>
                    <td className="team-actions-col">
                      <div className="customers-filters">
                        {res.status === "pending" ||
                        res.status === "confirmed" ? (
                          <>
                            <button
                              className="customer-primary-button"
                              disabled={isPending}
                              onClick={() =>
                                handleTransitionReservation(res.id, "seated")
                              }
                              type="button"
                            >
                              Seat
                            </button>
                            <button
                              className="customer-secondary-button"
                              disabled={isPending}
                              onClick={() =>
                                handleTransitionReservation(res.id, "cancelled")
                              }
                              type="button"
                            >
                              Cancel
                            </button>
                            <button
                              className="customer-secondary-button"
                              disabled={isPending}
                              onClick={() =>
                                handleTransitionReservation(res.id, "no_show")
                              }
                              type="button"
                            >
                              No-Show
                            </button>
                          </>
                        ) : null}
                        {res.status === "seated" ? (
                          <button
                            className="customer-primary-button"
                            disabled={isPending}
                            onClick={() =>
                              handleTransitionReservation(res.id, "completed")
                            }
                            type="button"
                          >
                            Complete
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

      {tableModal.open ? (
        <div aria-modal="true" className="customer-modal-backdrop" role="dialog">
          <div className="customer-dialog">
            <div className="customer-dialog-header">
              <div>
                <h2>
                  {tableModal.editing
                    ? `Edit Table ${tableModal.editing.tableNumber}`
                    : "Add Dining Table"}
                </h2>
                <p className="settings-card-subtitle">
                  Configure seating capacity and floor section.
                </p>
              </div>
              <button
                aria-label="Close modal"
                className="customer-close-button"
                onClick={() => setTableModal({ open: false, editing: null })}
                type="button"
              >
                ×
              </button>
            </div>

            <form className="customer-form" onSubmit={handleSaveTable}>
              <div className="customer-form-grid">
                <label className="form-field">
                  <span>Table number</span>
                  <input
                    onChange={(event) => setTNumber(event.target.value)}
                    placeholder="T1, Patio-2..."
                    required
                    type="text"
                    value={tNumber}
                  />
                </label>
                <label className="form-field">
                  <span>Section</span>
                  <input
                    onChange={(event) => setTSection(event.target.value)}
                    placeholder="Main Dining, Patio, Bar..."
                    required
                    type="text"
                    value={tSection}
                  />
                </label>
              </div>

              <div className="customer-form-grid">
                <label className="form-field">
                  <span>Capacity (seats)</span>
                  <input
                    max={40}
                    min={1}
                    onChange={(event) => setTCapacity(event.target.value)}
                    required
                    type="number"
                    value={tCapacity}
                  />
                </label>
                <label className="form-field">
                  <span>Status</span>
                  <select
                    onChange={(event) =>
                      setTStatus(event.target.value as DiningTableStatus)
                    }
                    value={tStatus}
                  >
                    <option value="available">Available</option>
                    <option value="occupied">Occupied</option>
                    <option value="reserved">Reserved</option>
                    <option value="cleaning">Cleaning</option>
                  </select>
                </label>
              </div>

              <label className="form-field">
                <span>Notes</span>
                <textarea
                  onChange={(event) => setTNotes(event.target.value)}
                  placeholder="Window booth, wheelchair accessible..."
                  rows={2}
                  value={tNotes}
                />
              </label>

              <div className="customer-dialog-actions">
                {tableModal.editing ? (
                  <button
                    className="customer-danger-button"
                    disabled={isPending}
                    onClick={() => {
                      const id = tableModal.editing!.id;
                      setTableModal({ open: false, editing: null });
                      handleDeleteTable(id);
                    }}
                    type="button"
                  >
                    Delete Table
                  </button>
                ) : null}
                <button
                  className="customer-secondary-button"
                  disabled={isPending}
                  onClick={() => setTableModal({ open: false, editing: null })}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="customer-primary-button"
                  disabled={isPending}
                  type="submit"
                >
                  {isPending ? "Saving..." : "Save Table"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {resModal.open ? (
        <div aria-modal="true" className="customer-modal-backdrop" role="dialog">
          <div className="customer-dialog">
            <div className="customer-dialog-header">
              <div>
                <h2>
                  {resModal.isWalkIn ? "Seat Walk-In Guest" : "New Reservation"}
                </h2>
                <p className="settings-card-subtitle">
                  Time slot overlaps and capacity limits are validated
                  automatically.
                </p>
              </div>
              <button
                aria-label="Close modal"
                className="customer-close-button"
                onClick={() => setResModal({ open: false, isWalkIn: false })}
                type="button"
              >
                ×
              </button>
            </div>

            <form className="customer-form" onSubmit={handleCreateReservation}>
              <label className="form-field">
                <span>Existing customer (optional)</span>
                <select
                  onChange={(event) => {
                    const selected = customers.find(
                      (c) => c.id === event.target.value,
                    );
                    setRCustomerId(event.target.value);
                    if (selected) {
                      setRGuestName(selected.name);
                      if (selected.phone) {
                        setRGuestPhone(selected.phone);
                      }
                    }
                  }}
                  value={rCustomerId}
                >
                  <option value="">Walk-in / New guest</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.phone ? ` (${c.phone})` : ""}
                    </option>
                  ))}
                </select>
              </label>

              <div className="customer-form-grid">
                <label className="form-field">
                  <span>Guest name</span>
                  <input
                    onChange={(event) => setRGuestName(event.target.value)}
                    placeholder="Guest full name"
                    required
                    type="text"
                    value={rGuestName}
                  />
                </label>
                <label className="form-field">
                  <span>Phone</span>
                  <input
                    onChange={(event) => setRGuestPhone(event.target.value)}
                    placeholder="+1 555-0140"
                    type="text"
                    value={rGuestPhone}
                  />
                </label>
              </div>

              <div className="customer-form-grid">
                <label className="form-field">
                  <span>Table</span>
                  <select
                    onChange={(event) => setRTableId(event.target.value)}
                    value={rTableId}
                  >
                    <option value="">Assign later</option>
                    {tables.map((t) => (
                      <option key={t.id} value={t.id}>
                        Table {t.tableNumber} ({t.section} · {t.capacity} seats
                        · {tableStatusLabels[t.status]})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="form-field">
                  <span>Party size</span>
                  <input
                    max={40}
                    min={1}
                    onChange={(event) => setRPartySize(event.target.value)}
                    required
                    type="number"
                    value={rPartySize}
                  />
                </label>
              </div>

              <div className="customer-form-grid">
                <label className="form-field">
                  <span>Date</span>
                  <input
                    onChange={(event) => setRDate(event.target.value)}
                    required
                    type="date"
                    value={rDate}
                  />
                </label>
                <label className="form-field">
                  <span>Time</span>
                  <input
                    onChange={(event) => setRTime(event.target.value)}
                    required
                    type="time"
                    value={rTime}
                  />
                </label>
                <label className="form-field">
                  <span>Duration (min)</span>
                  <input
                    max={360}
                    min={15}
                    onChange={(event) => setRDuration(event.target.value)}
                    required
                    step={15}
                    type="number"
                    value={rDuration}
                  />
                </label>
              </div>

              <label className="form-field">
                <span>Link active order (optional)</span>
                <select
                  onChange={(event) => setROrderId(event.target.value)}
                  value={rOrderId}
                >
                  <option value="">No order linked yet</option>
                  {activeOrders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.orderNumber} — {o.customerName}
                    </option>
                  ))}
                </select>
              </label>

              <label className="form-field">
                <span>Notes</span>
                <textarea
                  onChange={(event) => setRNotes(event.target.value)}
                  placeholder="High chair needed, birthday dessert, allergies..."
                  rows={2}
                  value={rNotes}
                />
              </label>

              <div className="customer-dialog-actions">
                <button
                  className="customer-secondary-button"
                  disabled={isPending}
                  onClick={() => setResModal({ open: false, isWalkIn: false })}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="customer-primary-button"
                  disabled={isPending}
                  type="submit"
                >
                  {isPending
                    ? "Saving..."
                    : resModal.isWalkIn && rTableId
                      ? "Seat Guest Now"
                      : "Save Reservation"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
