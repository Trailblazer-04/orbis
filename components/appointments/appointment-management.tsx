"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import {
  changeAppointmentStatusAction,
  saveAppointmentAction,
} from "@/app/dashboard/appointments/actions";
import type {
  Appointment,
  AppointmentActionResult,
  AppointmentStatus,
} from "@/lib/validations/appointment";

type CustomerOption = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
};

type ServiceOption = {
  id: string;
  name: string;
  category: string;
  price: number;
  duration_minutes: number;
  is_active: boolean;
};

type StaffOption = {
  userId: string;
  name: string;
  role: "owner" | "admin" | "member";
};

type AppointmentDialog =
  | { mode: "create" }
  | { mode: "edit"; appointment: Appointment }
  | { mode: "status"; appointment: Appointment }
  | null;

type FilterTab =
  | "all"
  | "upcoming"
  | "pending"
  | "confirmed"
  | "completed"
  | "cancelled";

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "INR",
});

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const statusLabels: Record<AppointmentStatus, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No-show",
};

const paymentLabels: Record<Appointment["payment_status"], string> = {
  paid: "Paid",
  partially_paid: "Partial",
  unpaid: "Unpaid",
};

function formatDate(value: string) {
  return dateFormatter.format(new Date(`${value.slice(0, 10)}T12:00:00Z`));
}

function formatTime(value: string) {
  const [hoursText, minutesText] = value.split(":");
  const hours = Number(hoursText);
  const minutes = Number(minutesText);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return value;
  const period = hours >= 12 ? "PM" : "AM";
  const displayHours = hours % 12 === 0 ? 12 : hours % 12;
  return `${displayHours}:${String(minutes).padStart(2, "0")} ${period}`;
}

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

export function AppointmentManagement({
  appointments: initialAppointments,
  customers,
  services,
  staff,
  canManage,
  loadError,
}: {
  appointments: Appointment[];
  customers: CustomerOption[];
  services: ServiceOption[];
  staff: StaffOption[];
  canManage: boolean;
  loadError: string | null;
}) {
  const router = useRouter();
  const [appointments, setAppointments] =
    useState<Appointment[]>(initialAppointments);
  const [filterTab, setFilterTab] = useState<FilterTab>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [dialog, setDialog] = useState<AppointmentDialog>(null);

  const staffNameById = useMemo(
    () => new Map(staff.map((member) => [member.userId, member.name])),
    [staff],
  );
  const today = todayIsoDate();

  const filteredAppointments = useMemo(() => {
    const normalized = searchQuery.trim().toLowerCase();
    return appointments.filter((appointment) => {
      if (filterTab === "upcoming") {
        const isUpcoming =
          (appointment.status === "pending" ||
            appointment.status === "confirmed") &&
          appointment.scheduled_date >= today;
        if (!isUpcoming) return false;
      } else if (filterTab === "cancelled") {
        if (
          appointment.status !== "cancelled" &&
          appointment.status !== "no_show"
        ) {
          return false;
        }
      } else if (filterTab !== "all" && appointment.status !== filterTab) {
        return false;
      }

      if (!normalized) return true;
      const staffName = appointment.assigned_to
        ? staffNameById.get(appointment.assigned_to) ?? ""
        : "";
      return (
        appointment.appointment_number.toLowerCase().includes(normalized) ||
        appointment.customer_name.toLowerCase().includes(normalized) ||
        appointment.service_name.toLowerCase().includes(normalized) ||
        staffName.toLowerCase().includes(normalized)
      );
    });
  }, [appointments, filterTab, searchQuery, staffNameById, today]);

  const upcomingCount = appointments.filter(
    (item) =>
      (item.status === "pending" || item.status === "confirmed") &&
      item.scheduled_date >= today,
  ).length;
  const pendingCount = appointments.filter(
    (item) => item.status === "pending",
  ).length;
  const completedCount = appointments.filter(
    (item) => item.status === "completed",
  ).length;
  const collectedRevenue = appointments
    .filter((item) => item.status !== "cancelled" && item.status !== "no_show")
    .reduce((sum, item) => sum + Number(item.amount_paid), 0);

  const activeServices = services.filter((service) => service.is_active);
  const canBook = canManage && customers.length > 0 && activeServices.length > 0;

  function handleSaved(saved: Appointment) {
    setAppointments((current) => {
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
          <p className="overview-eyebrow">SCHEDULING</p>
          <h1>Appointments</h1>
          <p className="service-page-subtitle">
            Book customer appointments, assign team members, and track
            completion and payments.
          </p>
        </div>
        {canManage && (
          <button
            className="customer-primary-button"
            disabled={!canBook}
            onClick={() => setDialog({ mode: "create" })}
            type="button"
          >
            <span>+</span>
            Book appointment
          </button>
        )}
      </header>

      {loadError && (
        <p className="customer-page-error" role="alert">
          {loadError}
        </p>
      )}

      {canManage && !canBook && (
        <div className="overview-first-data" role="status">
          <strong>Setup needed before booking appointments.</strong>
          <p>
            Add at least one customer and one active service to start scheduling
            appointments.
          </p>
          <div>
            {customers.length === 0 && (
              <Link href="/dashboard/customers">Add customers</Link>
            )}
            {activeServices.length === 0 && (
              <Link href="/dashboard/services">Add services</Link>
            )}
          </div>
        </div>
      )}

      <div className="service-summary-strip">
        <article className="settings-stat-box">
          <dt>Upcoming</dt>
          <dd>{upcomingCount}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>Pending confirmation</dt>
          <dd>{pendingCount}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>Completed</dt>
          <dd>{completedCount}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>Collected revenue</dt>
          <dd>{currencyFormatter.format(collectedRevenue)}</dd>
        </article>
      </div>

      <article className="customers-card">
        <div className="customers-toolbar appointment-toolbar">
          <div className="appointment-filter-tabs" role="tablist">
            {(
              [
                ["all", "All"],
                ["upcoming", "Upcoming"],
                ["pending", "Pending"],
                ["confirmed", "Confirmed"],
                ["completed", "Completed"],
                ["cancelled", "Cancelled"],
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
              aria-label="Search appointments"
              onChange={(event) => setSearchQuery(event.currentTarget.value)}
              placeholder="Search customer, service, or staff..."
              type="search"
              value={searchQuery}
            />
          </label>
        </div>

        {filteredAppointments.length === 0 ? (
          <div className="service-empty-state">
            <h2>
              {appointments.length === 0
                ? "No appointments scheduled yet"
                : "No appointments match this filter"}
            </h2>
            <p>
              {appointments.length === 0
                ? "Book your first customer appointment to start managing your daily schedule."
                : "Try switching status tabs or clearing your search."}
            </p>
          </div>
        ) : (
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Booking</th>
                  <th>Customer</th>
                  <th>Service</th>
                  <th>Assigned to</th>
                  <th>Date &amp; time</th>
                  <th>Status</th>
                  <th>Payment</th>
                  {canManage && <th className="team-actions-col">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filteredAppointments.map((appointment) => {
                  const staffName = appointment.assigned_to
                    ? staffNameById.get(appointment.assigned_to) ?? "Team member"
                    : "Unassigned";
                  const canEdit =
                    appointment.status === "pending" ||
                    appointment.status === "confirmed";

                  return (
                    <tr key={appointment.id}>
                      <td className="team-date-cell">
                        <strong>{appointment.appointment_number}</strong>
                      </td>
                      <td>
                        <div className="service-name-cell">
                          <strong>{appointment.customer_name}</strong>
                          {appointment.customer_phone && (
                            <small>{appointment.customer_phone}</small>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className="service-name-cell">
                          <strong>{appointment.service_name}</strong>
                          <small>{appointment.duration_minutes} min</small>
                        </div>
                      </td>
                      <td className="team-email-cell">{staffName}</td>
                      <td className="team-date-cell">
                        <div>{formatDate(appointment.scheduled_date)}</div>
                        <small>{formatTime(appointment.start_time)}</small>
                      </td>
                      <td>
                        <span
                          className={`appointment-status-pill status-${appointment.status}`}
                        >
                          {statusLabels[appointment.status]}
                        </span>
                      </td>
                      <td>
                        <div className="service-name-cell">
                          <strong>
                            {currencyFormatter.format(Number(appointment.price))}
                          </strong>
                          <small>
                            {paymentLabels[appointment.payment_status]} (
                            {currencyFormatter.format(
                              Number(appointment.amount_paid),
                            )}
                            )
                          </small>
                        </div>
                      </td>
                      {canManage && (
                        <td className="team-actions-col team-invite-actions">
                          {canEdit && (
                            <button
                              className="settings-copy-button"
                              onClick={() =>
                                setDialog({ mode: "edit", appointment })
                              }
                              type="button"
                            >
                              Edit
                            </button>
                          )}
                          {canEdit && (
                            <button
                              className="customer-secondary-button team-remove-button"
                              onClick={() =>
                                setDialog({ mode: "status", appointment })
                              }
                              type="button"
                            >
                              Update status
                            </button>
                          )}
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
        <AppointmentDialogModal
          customers={customers}
          dialog={dialog}
          onClose={() => setDialog(null)}
          onSaved={handleSaved}
          services={services}
          staff={staff}
        />
      )}
    </section>
  );
}

function AppointmentDialogModal({
  dialog,
  customers,
  services,
  staff,
  onClose,
  onSaved,
}: {
  dialog: Exclude<AppointmentDialog, null>;
  customers: CustomerOption[];
  services: ServiceOption[];
  staff: StaffOption[];
  onClose: () => void;
  onSaved: (appointment: Appointment) => void;
}) {
  const isEditing = dialog.mode === "edit";
  const isStatusMode = dialog.mode === "status";
  const existing = "appointment" in dialog ? dialog.appointment : null;

  const [selectedServiceId, setSelectedServiceId] = useState(
    existing?.service_id ??
      services.find((service) => service.is_active)?.id ??
      "",
  );
  const [statusValue, setStatusValue] = useState<AppointmentStatus>(
    existing?.status === "pending" ? "confirmed" : "completed",
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submissionInProgress = useRef(false);
  const [result, setResult] = useState<AppointmentActionResult | null>(null);

  const selectedService = services.find(
    (service) => service.id === selectedServiceId,
  );
  const availableServices = services.filter(
    (service) => service.is_active || service.id === existing?.service_id,
  );

  async function handleSaveSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submissionInProgress.current) return;

    submissionInProgress.current = true;
    setIsSubmitting(true);
    setResult(null);

    try {
      const formData = new FormData(event.currentTarget);
      const response = await saveAppointmentAction(
        isEditing && existing ? existing.id : null,
        formData,
      );
      setResult(response);
      if (response.success && response.appointment) {
        onSaved(response.appointment);
      }
    } catch (error) {
      setResult({
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "We couldn't save this appointment.",
      });
    } finally {
      submissionInProgress.current = false;
      setIsSubmitting(false);
    }
  }

  async function handleStatusSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!existing || submissionInProgress.current) return;

    submissionInProgress.current = true;
    setIsSubmitting(true);
    setResult(null);

    try {
      const formData = new FormData(event.currentTarget);
      const response = await changeAppointmentStatusAction(
        existing.id,
        formData,
      );
      setResult(response);
      if (response.success && response.appointment) {
        onSaved(response.appointment);
      }
    } catch (error) {
      setResult({
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "We couldn't update this appointment.",
      });
    } finally {
      submissionInProgress.current = false;
      setIsSubmitting(false);
    }
  }

  const fieldErrors =
    result && !result.success ? result.fieldErrors : undefined;

  const allowedNextStatuses: AppointmentStatus[] =
    existing?.status === "pending"
      ? ["confirmed", "completed", "cancelled", "no_show"]
      : ["completed", "cancelled", "no_show"];

  return (
    <div
      className="customer-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) onClose();
      }}
    >
      <section
        aria-labelledby="appointment-dialog-title"
        aria-modal="true"
        className="customer-dialog"
        role="dialog"
      >
        <div className="customer-dialog-heading">
          <div>
            <p className="overview-eyebrow">
              {isStatusMode
                ? existing?.appointment_number
                : isEditing
                  ? "EDIT APPOINTMENT"
                  : "NEW APPOINTMENT"}
            </p>
            <h2 id="appointment-dialog-title">
              {isStatusMode
                ? "Update appointment status"
                : isEditing
                  ? `${existing?.appointment_number} · ${existing?.customer_name}`
                  : "Book appointment"}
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

        {isStatusMode && existing ? (
          <form className="settings-form" onSubmit={handleStatusSubmit}>
            <p className="settings-muted-note">
              {existing.customer_name} · {existing.service_name} (
              {currencyFormatter.format(Number(existing.price))})
            </p>

            <div className="form-field">
              <label htmlFor="appointment-next-status">New status</label>
              <select
                disabled={isSubmitting}
                id="appointment-next-status"
                name="status"
                onChange={(event) =>
                  setStatusValue(event.currentTarget.value as AppointmentStatus)
                }
                value={statusValue}
              >
                {allowedNextStatuses.map((statusOption) => (
                  <option key={statusOption} value={statusOption}>
                    {statusLabels[statusOption]}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="appointment-status-paid">
                Amount paid (INR, max {Number(existing.price).toFixed(2)})
              </label>
              <input
                defaultValue={Number(existing.amount_paid).toFixed(2)}
                disabled={isSubmitting}
                id="appointment-status-paid"
                max={Number(existing.price)}
                min={0}
                name="amountPaid"
                required
                step="0.01"
                type="number"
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
                {isSubmitting ? "Updating..." : "Save status"}
              </button>
            </div>
          </form>
        ) : (
          <form className="settings-form" onSubmit={handleSaveSubmit}>
            <div className="form-field">
              <label htmlFor="appointment-customer">Customer</label>
              <select
                defaultValue={existing?.customer_id ?? ""}
                disabled={isSubmitting}
                id="appointment-customer"
                name="customerId"
                required
              >
                <option value="">Select a customer</option>
                {customers.map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.name}
                  </option>
                ))}
              </select>
              {fieldErrors?.customerId && (
                <span className="field-error">{fieldErrors.customerId}</span>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="appointment-service">Service</label>
              <select
                disabled={isSubmitting}
                id="appointment-service"
                name="serviceId"
                onChange={(event) =>
                  setSelectedServiceId(event.currentTarget.value)
                }
                required
                value={selectedServiceId}
              >
                <option value="">Select a service</option>
                {availableServices.map((service) => (
                  <option key={service.id} value={service.id}>
                    {service.name} ({service.duration_minutes} min ·{" "}
                    {currencyFormatter.format(Number(service.price))})
                  </option>
                ))}
              </select>
              {fieldErrors?.serviceId && (
                <span className="field-error">{fieldErrors.serviceId}</span>
              )}
            </div>

            <div className="service-form-row">
              <div className="form-field">
                <label htmlFor="appointment-date">Date</label>
                <input
                  defaultValue={existing?.scheduled_date ?? todayIsoDate()}
                  disabled={isSubmitting}
                  id="appointment-date"
                  name="scheduledDate"
                  required
                  type="date"
                />
                {fieldErrors?.scheduledDate && (
                  <span className="field-error">
                    {fieldErrors.scheduledDate}
                  </span>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="appointment-time">Start time</label>
                <input
                  defaultValue={
                    existing ? existing.start_time.slice(0, 5) : "10:00"
                  }
                  disabled={isSubmitting}
                  id="appointment-time"
                  name="startTime"
                  required
                  type="time"
                />
                {fieldErrors?.startTime && (
                  <span className="field-error">{fieldErrors.startTime}</span>
                )}
              </div>
            </div>

            <div className="service-form-row">
              <div className="form-field">
                <label htmlFor="appointment-staff">Assign to team member</label>
                <select
                  defaultValue={existing?.assigned_to ?? ""}
                  disabled={isSubmitting}
                  id="appointment-staff"
                  name="assignedTo"
                >
                  <option value="">Unassigned</option>
                  {staff.map((member) => (
                    <option key={member.userId} value={member.userId}>
                      {member.name}
                    </option>
                  ))}
                </select>
                {fieldErrors?.assignedTo && (
                  <span className="field-error">{fieldErrors.assignedTo}</span>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="appointment-paid">
                  Amount paid
                  {selectedService
                    ? ` (of ${currencyFormatter.format(Number(selectedService.price))})`
                    : ""}
                </label>
                <input
                  defaultValue={
                    existing ? Number(existing.amount_paid).toFixed(2) : "0.00"
                  }
                  disabled={isSubmitting}
                  id="appointment-paid"
                  max={selectedService ? Number(selectedService.price) : undefined}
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
            </div>

            <div className="form-field">
              <label htmlFor="appointment-notes">Notes</label>
              <textarea
                defaultValue={existing?.notes ?? ""}
                disabled={isSubmitting}
                id="appointment-notes"
                maxLength={1000}
                name="notes"
                placeholder="Special requests, preparation notes, or location details..."
                rows={2}
              />
              {fieldErrors?.notes && (
                <span className="field-error">{fieldErrors.notes}</span>
              )}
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
                    : "Book appointment"}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
