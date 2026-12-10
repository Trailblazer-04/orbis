"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  createCustomer,
  deleteCustomer,
  updateCustomer,
} from "@/app/dashboard/customers/actions";
import { DashboardIcon } from "@/components/dashboard/dashboard-icon";
import type { AppointmentStatus } from "@/lib/validations/appointment";
import type { CampaignStatus } from "@/lib/validations/agency";
import type { EngagementStatus } from "@/lib/validations/consulting";
import type {
  Customer,
  CustomerActionResult,
} from "@/lib/validations/customer";

export type CustomerCampaignSummary = {
  id: string;
  customer_id: string;
  campaign_number: string;
  name: string;
  deadline: string;
  status: CampaignStatus;
  budget: number;
  spent: number;
};

export type CustomerReturnSummary = {
  id: string;
  customer_id: string | null;
  return_number: string;
  reason: string;
  status: string;
  refund_amount: number;
  created_at: string;
};

export type CustomerEngagementSummary = {
  id: string;
  customer_id: string;
  engagement_number: string;
  title: string;
  start_date: string;
  deadline: string;
  status: EngagementStatus;
  fee_amount: number;
  amount_paid: number;
};

export type CustomerAppointmentSummary = {
  id: string;
  customer_id: string;
  appointment_number: string;
  service_name: string;
  scheduled_date: string;
  start_time: string;
  status: AppointmentStatus;
  price: number;
  amount_paid: number;
};

type CustomerFilter = "all" | "with-email" | "without-email" | "with-phone";
type CustomerDialog =
  | { mode: "create" }
  | { mode: "view" | "edit" | "delete"; customer: Customer }
  | null;

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "INR",
});

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

function getInitials(name: string) {
  return (
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "?"
  );
}

function getCustomerErrorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}

const statusLabels: Record<AppointmentStatus, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No-show",
};

function formatTime(value: string) {
  const [hoursText, minutesText] = value.split(":");
  const hours = Number(hoursText);
  const minutes = Number(minutesText);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return value;
  const period = hours >= 12 ? "PM" : "AM";
  const displayHours = hours % 12 === 0 ? 12 : hours % 12;
  return `${displayHours}:${String(minutes).padStart(2, "0")} ${period}`;
}

const engagementStatusLabels: Record<EngagementStatus, string> = {
  upcoming: "Upcoming",
  active: "Active",
  on_hold: "On hold",
  completed: "Completed",
  cancelled: "Cancelled",
};

const campaignStatusLabels: Record<CampaignStatus, string> = {
  planning: "Planning",
  active: "Active",
  paused: "Paused",
  completed: "Completed",
  cancelled: "Cancelled",
};

const accountStatusLabels: Record<string, string> = {
  lead: "Lead",
  active: "Active",
  paused: "Paused",
  archived: "Archived",
};

export function CustomerManagement({
  customers: initialCustomers,
  appointments = [],
  engagements = [],
  campaigns = [],
  returns = [],
  isServiceBusiness = false,
  isConsultingBusiness = false,
  isAgencyBusiness = false,
  hasReturnsModule = false,
  canManage,
  loadError,
}: {
  customers: Customer[];
  appointments?: CustomerAppointmentSummary[];
  engagements?: CustomerEngagementSummary[];
  campaigns?: CustomerCampaignSummary[];
  returns?: CustomerReturnSummary[];
  isServiceBusiness?: boolean;
  isConsultingBusiness?: boolean;
  isAgencyBusiness?: boolean;
  hasReturnsModule?: boolean;
  canManage: boolean;
  loadError: string | null;
}) {
  const [customers, setCustomers] = useState(initialCustomers);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<CustomerFilter>("all");
  const [dialog, setDialog] = useState<CustomerDialog>(null);
  const [pageError, setPageError] = useState("");

  const appointmentsByCustomer = useMemo(() => {
    const map = new Map<string, CustomerAppointmentSummary[]>();
    for (const appointment of appointments) {
      const list = map.get(appointment.customer_id) ?? [];
      list.push(appointment);
      map.set(appointment.customer_id, list);
    }
    return map;
  }, [appointments]);

  const engagementsByCustomer = useMemo(() => {
    const map = new Map<string, CustomerEngagementSummary[]>();
    for (const engagement of engagements) {
      const list = map.get(engagement.customer_id) ?? [];
      list.push(engagement);
      map.set(engagement.customer_id, list);
    }
    return map;
  }, [engagements]);

  const campaignsByCustomer = useMemo(() => {
    const map = new Map<string, CustomerCampaignSummary[]>();
    for (const campaign of campaigns) {
      const list = map.get(campaign.customer_id) ?? [];
      list.push(campaign);
      map.set(campaign.customer_id, list);
    }
    return map;
  }, [campaigns]);

  const returnsByCustomer = useMemo(() => {
    const map = new Map<string, CustomerReturnSummary[]>();
    for (const ret of returns) {
      if (!ret.customer_id) continue;
      const list = map.get(ret.customer_id) ?? [];
      list.push(ret);
      map.set(ret.customer_id, list);
    }
    return map;
  }, [returns]);

  useEffect(() => {
    setCustomers(initialCustomers);
  }, [initialCustomers]);

  useEffect(() => {
    if (!dialog) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setDialog(null);
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [dialog]);

  const filteredCustomers = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase();

    return customers.filter((customer) => {
      const matchesSearch =
        !normalizedSearch ||
        customer.name.toLocaleLowerCase().includes(normalizedSearch) ||
        customer.email?.toLocaleLowerCase().includes(normalizedSearch) ||
        customer.company_name?.toLocaleLowerCase().includes(normalizedSearch);

      const matchesFilter =
        filter === "all" ||
        (filter === "with-email" && Boolean(customer.email)) ||
        (filter === "without-email" && !customer.email) ||
        (filter === "with-phone" && Boolean(customer.phone));

      return matchesSearch && matchesFilter;
    });
  }, [customers, filter, search]);

  function handleSaved(customer: Customer) {
    setCustomers((current) => {
      const exists = current.some((item) => item.id === customer.id);
      return exists
        ? current.map((item) => (item.id === customer.id ? customer : item))
        : [customer, ...current];
    });
    setDialog(null);
    setPageError("");
  }

  function handleDeleted(customer: Customer) {
    setCustomers((current) => current.filter((item) => item.id !== customer.id));
    setDialog(null);
    setPageError("");
  }

  return (
    <section className="customers-page">
      <div className="customers-page-heading">
        <div>
          <p className="overview-eyebrow">
            {isAgencyBusiness ? "CLIENT ACCOUNTS" : "RELATIONSHIPS"}
          </p>
          <h1>{isAgencyBusiness ? "Agency Clients" : "Customers"}</h1>
          <p className="customers-page-subtitle">
            {isAgencyBusiness
              ? "Manage client companies, primary contacts, account status, and campaign history."
              : "Keep customer details organized and close at hand."}
          </p>
        </div>
        {canManage && (
          <button
            className="customer-primary-button"
            onClick={() => setDialog({ mode: "create" })}
            type="button"
          >
            <span aria-hidden="true">+</span>
            Add customer
          </button>
        )}
      </div>

      {(pageError || loadError) && (
        <p className="customer-page-error" role="alert">
          {pageError || `Unable to load customers: ${loadError}`}
        </p>
      )}

      <div className="customers-card">
        <div className="customers-toolbar">
          <div className="customer-search">
            <svg
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="1.7"
              viewBox="0 0 24 24"
            >
              <circle cx="10.8" cy="10.8" r="6.8" />
              <path d="m16 16 5 5" />
            </svg>
            <input
              aria-label="Search customers by name or email"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search customers..."
              type="search"
              value={search}
            />
            {search && (
              <button
                aria-label="Clear search"
                className="customer-search-clear"
                onClick={() => setSearch("")}
                type="button"
              >
                ×
              </button>
            )}
          </div>

          <div className="customers-toolbar-end">
            <label className="customer-filter">
              <span>Filter</span>
              <select
                aria-label="Filter customers"
                onChange={(event) =>
                  setFilter(event.target.value as CustomerFilter)
                }
                value={filter}
              >
                <option value="all">All customers</option>
                <option value="with-email">Has email</option>
                <option value="without-email">No email</option>
                <option value="with-phone">Has phone</option>
              </select>
            </label>
            <span className="customer-count">
              {filteredCustomers.length}{" "}
              {filteredCustomers.length === 1 ? "customer" : "customers"}
            </span>
          </div>
        </div>

        {loadError ? (
          <div className="customers-state">
            <span className="customer-state-icon error-state-icon">!</span>
            <h2>Customers couldn&apos;t be loaded</h2>
            <p>Check your connection and refresh this page.</p>
          </div>
        ) : customers.length === 0 ? (
          <div className="customers-state">
            <span className="customer-state-icon">
              <DashboardIcon name="customers" />
            </span>
            <h2>No customers yet</h2>
            <p>
              Add your first customer to start keeping their details in one
              place.
            </p>
            {canManage && (
              <button
                className="customer-secondary-button"
                onClick={() => setDialog({ mode: "create" })}
                type="button"
              >
                Add your first customer
              </button>
            )}
          </div>
        ) : filteredCustomers.length === 0 ? (
          <div className="customers-state compact-state">
            <span className="customer-state-icon">
              <DashboardIcon name="customers" />
            </span>
            <h2>No matching customers</h2>
            <p>Try a different search or filter.</p>
            <button
              className="customer-text-button"
              onClick={() => {
                setSearch("");
                setFilter("all");
              }}
              type="button"
            >
              Clear search and filters
            </button>
          </div>
        ) : (
          <div className="customers-table-wrap">
            <table className="customers-table">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Email</th>
                  <th scope="col">Phone</th>
                  <th scope="col">
                    {isServiceBusiness
                      ? "Total appointments"
                      : isConsultingBusiness
                        ? "Engagements"
                        : isAgencyBusiness
                          ? "Campaigns"
                          : "Total orders"}
                  </th>
                  <th scope="col">
                    {isServiceBusiness || isConsultingBusiness
                      ? "Total spent"
                      : isAgencyBusiness
                        ? "Account status"
                        : "Total spending"}
                  </th>
                  <th scope="col">Date added</th>
                  <th scope="col">
                    <span className="visually-hidden">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredCustomers.map((customer) => {
                  const customerAppointments =
                    appointmentsByCustomer.get(customer.id) ?? [];
                  const customerEngagements =
                    engagementsByCustomer.get(customer.id) ?? [];
                  const customerCampaigns =
                    campaignsByCustomer.get(customer.id) ?? [];
                  const serviceSpent = customerAppointments
                    .filter(
                      (item) =>
                        item.status !== "cancelled" &&
                        item.status !== "no_show",
                    )
                    .reduce((sum, item) => sum + Number(item.amount_paid), 0);
                  const consultingSpent = customerEngagements
                    .filter((item) => item.status !== "cancelled")
                    .reduce((sum, item) => sum + Number(item.amount_paid), 0);

                  return (
                  <tr key={customer.id}>
                    <td>
                      <div className="customer-identity">
                        <span className="customer-avatar">
                          {getInitials(customer.name)}
                        </span>
                        <span className="customer-identity-copy">
                          <strong>
                            {isAgencyBusiness && customer.company_name
                              ? customer.company_name
                              : customer.name}
                          </strong>
                          {isAgencyBusiness && customer.company_name && (
                            <small>{customer.name}</small>
                          )}
                        </span>
                      </div>
                    </td>
                    <td>
                      {customer.email || (
                        <span className="muted-value">—</span>
                      )}
                    </td>
                    <td>{customer.phone || <span className="muted-value">—</span>}</td>
                    <td>
                      {isServiceBusiness
                        ? customerAppointments.length
                        : isConsultingBusiness
                          ? customerEngagements.length
                          : isAgencyBusiness
                            ? customerCampaigns.length
                            : customer.total_orders}
                    </td>
                    <td className="customer-spending">
                      {isAgencyBusiness ? (
                        <span
                          className={`settings-role-pill ${
                            customer.account_status === "active"
                              ? "role-owner"
                              : ""
                          }`}
                        >
                          {accountStatusLabels[customer.account_status] ??
                            "Active"}
                        </span>
                      ) : (
                        currencyFormatter.format(
                          isServiceBusiness
                            ? serviceSpent
                            : isConsultingBusiness
                              ? consultingSpent
                              : customer.total_spending,
                        )
                      )}
                    </td>
                    <td>
                      {dateFormatter.format(new Date(customer.created_at))}
                    </td>
                    <td>
                      <div className="customer-row-actions">
                        <button
                          aria-label={`View ${customer.name}`}
                          onClick={() => setDialog({ mode: "view", customer })}
                          type="button"
                        >
                          View
                        </button>
                        {canManage && (
                          <>
                            <button
                              aria-label={`Edit ${customer.name}`}
                              onClick={() =>
                                setDialog({ mode: "edit", customer })
                              }
                              type="button"
                            >
                              Edit
                            </button>
                            <button
                              aria-label={`Delete ${customer.name}`}
                              className="delete-action"
                              onClick={() =>
                                setDialog({ mode: "delete", customer })
                              }
                              type="button"
                            >
                              Delete
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {dialog && (
        <CustomerDialog
          appointments={
            "customer" in dialog
              ? appointmentsByCustomer.get(dialog.customer.id) ?? []
              : []
          }
          campaigns={
            "customer" in dialog
              ? campaignsByCustomer.get(dialog.customer.id) ?? []
              : []
          }
          canManage={canManage}
          dialog={dialog}
          engagements={
            "customer" in dialog
              ? engagementsByCustomer.get(dialog.customer.id) ?? []
              : []
          }
          isAgencyBusiness={isAgencyBusiness}
          isConsultingBusiness={isConsultingBusiness}
          isServiceBusiness={isServiceBusiness}
          hasReturnsModule={hasReturnsModule}
          returns={
            "customer" in dialog
              ? returnsByCustomer.get(dialog.customer.id) ?? []
              : []
          }
          onClose={() => {
            setDialog(null);
            setPageError("");
          }}
          onDeleted={handleDeleted}
          onEdit={(customer) => setDialog({ mode: "edit", customer })}
          onSaved={handleSaved}
        />
      )}
    </section>
  );
}

function CustomerDialog({
  dialog,
  appointments,
  engagements,
  campaigns,
  returns,
  isServiceBusiness,
  isConsultingBusiness,
  isAgencyBusiness,
  hasReturnsModule,
  canManage,
  onClose,
  onSaved,
  onDeleted,
  onEdit,
}: {
  dialog: Exclude<CustomerDialog, null>;
  appointments: CustomerAppointmentSummary[];
  engagements: CustomerEngagementSummary[];
  campaigns: CustomerCampaignSummary[];
  returns: CustomerReturnSummary[];
  isServiceBusiness: boolean;
  isConsultingBusiness: boolean;
  isAgencyBusiness: boolean;
  hasReturnsModule: boolean;
  canManage: boolean;
  onClose: () => void;
  onSaved: (customer: Customer) => void;
  onDeleted: (customer: Customer) => void;
  onEdit: (customer: Customer) => void;
}) {
  const customer = "customer" in dialog ? dialog.customer : null;
  const isEditing = dialog.mode === "edit";
  const isCreating = dialog.mode === "create";
  const isViewing = dialog.mode === "view";
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submissionInProgress = useRef(false);
  const [result, setResult] = useState<CustomerActionResult | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const fieldErrors =
    result && !result.success ? result.fieldErrors : undefined;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submissionInProgress.current) return;

    submissionInProgress.current = true;
    setIsSubmitting(true);
    setResult(null);

    try {
      const formData = new FormData(event.currentTarget);
      const actionResult =
        isEditing && customer
          ? await updateCustomer(customer.id, formData)
          : await createCustomer(formData);

      setResult(actionResult);
      if (actionResult.success && actionResult.customer) {
        onSaved(actionResult.customer);
      }
    } catch (error) {
      setResult({
        success: false,
        message: getCustomerErrorMessage(error),
      });
    } finally {
      submissionInProgress.current = false;
      setIsSubmitting(false);
    }
  }

  async function handleDelete() {
    if (!customer || submissionInProgress.current) return;

    submissionInProgress.current = true;
    setIsSubmitting(true);
    setDeleteError("");

    try {
      const deleteResult = await deleteCustomer(customer.id);
      if (!deleteResult.success) {
        setDeleteError(
          deleteResult.message ??
            "We couldn't delete this customer. Please try again.",
        );
        return;
      }
      onDeleted(customer);
    } catch (error) {
      setDeleteError(getCustomerErrorMessage(error));
    } finally {
      submissionInProgress.current = false;
      setIsSubmitting(false);
    }
  }

  const title = isCreating
    ? "Add customer"
    : isEditing
      ? "Edit customer"
      : dialog.mode === "delete"
        ? "Delete customer?"
        : customer?.name ?? "Customer details";

  return (
    <div
      className="customer-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) onClose();
      }}
    >
      <section
        aria-labelledby="customer-dialog-title"
        aria-modal="true"
        className="customer-dialog"
        role="dialog"
      >
        <div className="customer-dialog-heading">
          <div>
            <p className="overview-eyebrow">
              {isCreating ? "NEW CONTACT" : "CUSTOMER DETAILS"}
            </p>
            <h2 id="customer-dialog-title">{title}</h2>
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

        {dialog.mode === "delete" && customer ? (
          <div className="customer-delete-content">
            <p>
              This will permanently remove <strong>{customer.name}</strong>{" "}
              from your business customer list.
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
                {isSubmitting ? "Deleting..." : "Delete customer"}
              </button>
            </div>
          </div>
        ) : isViewing && customer ? (
          <div className="customer-detail-content">
            <div className="customer-detail-identity">
              <span className="customer-avatar detail-avatar">
                {getInitials(customer.name)}
              </span>
              <div>
                <strong>{customer.name}</strong>
                <span>Customer since {dateFormatter.format(new Date(customer.created_at))}</span>
              </div>
            </div>
            <dl className="customer-detail-list">
              <div>
                <dt>Email</dt>
                <dd>{customer.email || "Not provided"}</dd>
              </div>
              <div>
                <dt>Phone</dt>
                <dd>{customer.phone || "Not provided"}</dd>
              </div>
              {isServiceBusiness ? (
                <>
                  <div>
                    <dt>Total appointments</dt>
                    <dd>{appointments.length}</dd>
                  </div>
                  <div>
                    <dt>Completed</dt>
                    <dd>
                      {
                        appointments.filter(
                          (item) => item.status === "completed",
                        ).length
                      }
                    </dd>
                  </div>
                  <div>
                    <dt>Cancelled &amp; missed</dt>
                    <dd>
                      {
                        appointments.filter(
                          (item) =>
                            item.status === "cancelled" ||
                            item.status === "no_show",
                        ).length
                      }
                    </dd>
                  </div>
                  <div>
                    <dt>Total amount spent</dt>
                    <dd>
                      {currencyFormatter.format(
                        appointments
                          .filter(
                            (item) =>
                              item.status !== "cancelled" &&
                              item.status !== "no_show",
                          )
                          .reduce(
                            (sum, item) => sum + Number(item.amount_paid),
                            0,
                          ),
                      )}
                    </dd>
                  </div>
                </>
              ) : isConsultingBusiness ? (
                <>
                  <div>
                    <dt>Total engagements</dt>
                    <dd>{engagements.length}</dd>
                  </div>
                  <div>
                    <dt>Completed</dt>
                    <dd>
                      {
                        engagements.filter((item) => item.status === "completed")
                          .length
                      }
                    </dd>
                  </div>
                  <div>
                    <dt>Active / Upcoming</dt>
                    <dd>
                      {
                        engagements.filter(
                          (item) =>
                            item.status === "active" ||
                            item.status === "upcoming",
                        ).length
                      }
                    </dd>
                  </div>
                  <div>
                    <dt>Total fees paid</dt>
                    <dd>
                      {currencyFormatter.format(
                        engagements
                          .filter((item) => item.status !== "cancelled")
                          .reduce(
                            (sum, item) => sum + Number(item.amount_paid),
                            0,
                          ),
                      )}
                    </dd>
                  </div>
                </>
              ) : isAgencyBusiness ? (
                <>
                  <div>
                    <dt>Company</dt>
                    <dd>{customer.company_name || "Not provided"}</dd>
                  </div>
                  <div>
                    <dt>Account status</dt>
                    <dd>
                      {accountStatusLabels[customer.account_status] ?? "Active"}
                    </dd>
                  </div>
                  <div>
                    <dt>Website</dt>
                    <dd>{customer.website || "Not provided"}</dd>
                  </div>
                  <div>
                    <dt>Total budget</dt>
                    <dd>
                      {currencyFormatter.format(
                        campaigns
                          .filter((item) => item.status !== "cancelled")
                          .reduce((sum, item) => sum + Number(item.budget), 0),
                      )}
                    </dd>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <dt>Total orders</dt>
                    <dd>{customer.total_orders}</dd>
                  </div>
                  <div>
                    <dt>Total spending</dt>
                    <dd>{currencyFormatter.format(customer.total_spending)}</dd>
                  </div>
                  {hasReturnsModule && (
                    <>
                      <div>
                        <dt>Returns</dt>
                        <dd>{returns.length}</dd>
                      </div>
                      <div>
                        <dt>Total refunded</dt>
                        <dd>
                          {currencyFormatter.format(
                            returns
                              .filter((item) => item.status === "refunded")
                              .reduce(
                                (sum, item) => sum + Number(item.refund_amount),
                                0,
                              ),
                          )}
                        </dd>
                      </div>
                    </>
                  )}
                </>
              )}
            </dl>
            {isAgencyBusiness && customer.notes && (
              <p className="settings-muted-note">{customer.notes}</p>
            )}
            {hasReturnsModule &&
              !isServiceBusiness &&
              !isConsultingBusiness &&
              !isAgencyBusiness && (
                <div className="customer-appointments-section">
                  <div className="settings-modules-header">
                    <h3>Return &amp; refund history</h3>
                    <Link
                      className="settings-inline-link"
                      href="/dashboard/returns"
                    >
                      Open returns
                    </Link>
                  </div>
                  {returns.length === 0 ? (
                    <p className="settings-muted-note">
                      No returns recorded for this customer.
                    </p>
                  ) : (
                    <ul className="customer-appointment-list">
                      {returns.slice(0, 6).map((item) => (
                        <li className="customer-appointment-item" key={item.id}>
                          <div>
                            <strong>
                              {item.return_number} · {item.reason}
                            </strong>
                            <small>
                              {dateFormatter.format(new Date(item.created_at))}
                            </small>
                          </div>
                          <div className="customer-appointment-meta">
                            <span className="consulting-status-pill">
                              {item.status}
                            </span>
                            <small>
                              {currencyFormatter.format(
                                Number(item.refund_amount),
                              )}
                            </small>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            {isAgencyBusiness && (
              <div className="customer-appointments-section">
                <div className="settings-modules-header">
                  <h3>Client campaigns</h3>
                  <Link
                    className="settings-inline-link"
                    href="/dashboard/campaigns"
                  >
                    Open campaigns
                  </Link>
                </div>
                {campaigns.length === 0 ? (
                  <p className="settings-muted-note">
                    No campaigns created for this client yet.
                  </p>
                ) : (
                  <ul className="customer-appointment-list">
                    {campaigns.slice(0, 6).map((item) => (
                      <li className="customer-appointment-item" key={item.id}>
                        <div>
                          <strong>
                            {item.name} · {item.campaign_number}
                          </strong>
                          <small>
                            Due{" "}
                            {dateFormatter.format(
                              new Date(`${item.deadline.slice(0, 10)}T12:00:00Z`),
                            )}
                          </small>
                        </div>
                        <div className="customer-appointment-meta">
                          <span
                            className={`consulting-status-pill status-${item.status === "planning" ? "upcoming" : item.status}`}
                          >
                            {campaignStatusLabels[item.status]}
                          </span>
                          <small>
                            {currencyFormatter.format(Number(item.spent))} /{" "}
                            {currencyFormatter.format(Number(item.budget))}
                          </small>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            {isConsultingBusiness && (
              <div className="customer-appointments-section">
                <div className="settings-modules-header">
                  <h3>Client engagements</h3>
                  <Link
                    className="settings-inline-link"
                    href="/dashboard/engagements"
                  >
                    Open engagements
                  </Link>
                </div>
                {engagements.length === 0 ? (
                  <p className="settings-muted-note">
                    No engagements recorded for this client yet.
                  </p>
                ) : (
                  <ul className="customer-appointment-list">
                    {engagements.slice(0, 6).map((item) => (
                      <li className="customer-appointment-item" key={item.id}>
                        <div>
                          <strong>
                            {item.title} · {item.engagement_number}
                          </strong>
                          <small>
                            Due{" "}
                            {dateFormatter.format(
                              new Date(`${item.deadline.slice(0, 10)}T12:00:00Z`),
                            )}
                          </small>
                        </div>
                        <div className="customer-appointment-meta">
                          <span
                            className={`consulting-status-pill status-${item.status}`}
                          >
                            {engagementStatusLabels[item.status]}
                          </span>
                          <small>
                            {currencyFormatter.format(Number(item.amount_paid))}{" "}
                            /{" "}
                            {currencyFormatter.format(Number(item.fee_amount))}
                          </small>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            {isServiceBusiness && (
              <div className="customer-appointments-section">
                <div className="settings-modules-header">
                  <h3>Recent &amp; upcoming appointments</h3>
                  <Link
                    className="settings-inline-link"
                    href="/dashboard/appointments"
                  >
                    Open schedule
                  </Link>
                </div>
                {appointments.length === 0 ? (
                  <p className="settings-muted-note">
                    No appointments recorded for this customer yet.
                  </p>
                ) : (
                  <ul className="customer-appointment-list">
                    {appointments.slice(0, 6).map((item) => (
                      <li className="customer-appointment-item" key={item.id}>
                        <div>
                          <strong>
                            {item.service_name} · {item.appointment_number}
                          </strong>
                          <small>
                            {dateFormatter.format(
                              new Date(`${item.scheduled_date.slice(0, 10)}T12:00:00Z`),
                            )}{" "}
                            at {formatTime(item.start_time)}
                          </small>
                        </div>
                        <div className="customer-appointment-meta">
                          <span
                            className={`appointment-status-pill status-${item.status}`}
                          >
                            {statusLabels[item.status]}
                          </span>
                          <small>
                            {currencyFormatter.format(Number(item.amount_paid))}{" "}
                            / {currencyFormatter.format(Number(item.price))}
                          </small>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            <div className="customer-dialog-actions">
              <button
                className="customer-secondary-button"
                onClick={onClose}
                type="button"
              >
                Close
              </button>
              {canManage && (
                <button
                  className="customer-primary-button"
                  onClick={() => onEdit(customer)}
                  type="button"
                >
                  Edit customer
                </button>
              )}
            </div>
          </div>
        ) : (
          <form className="customer-form" onSubmit={handleSubmit}>
            <div className="form-field">
              <label htmlFor="customer-name">
                {isAgencyBusiness ? "Primary contact name" : "Name"}
              </label>
              <input
                autoFocus
                aria-invalid={Boolean(fieldErrors?.name)}
                defaultValue={customer?.name ?? ""}
                id="customer-name"
                maxLength={120}
                minLength={2}
                name="name"
                placeholder={isAgencyBusiness ? "Contact person" : "Customer name"}
                required
              />
              {fieldErrors?.name && (
                <span className="field-error">{fieldErrors.name}</span>
              )}
            </div>
            {isAgencyBusiness && (
              <>
                <div className="form-field">
                  <label htmlFor="customer-company">Company / Brand name</label>
                  <input
                    defaultValue={customer?.company_name ?? ""}
                    id="customer-company"
                    maxLength={120}
                    name="companyName"
                    placeholder="e.g. Acme Studio"
                  />
                </div>
                <div className="service-form-row">
                  <div className="form-field">
                    <label htmlFor="customer-status">Account status</label>
                    <select
                      defaultValue={customer?.account_status ?? "active"}
                      id="customer-status"
                      name="accountStatus"
                    >
                      <option value="lead">Lead</option>
                      <option value="active">Active</option>
                      <option value="paused">Paused</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>
                  <div className="form-field">
                    <label htmlFor="customer-website">Website</label>
                    <input
                      defaultValue={customer?.website ?? ""}
                      id="customer-website"
                      maxLength={254}
                      name="website"
                      placeholder="https://example.com"
                    />
                  </div>
                </div>
                <div className="form-field">
                  <label htmlFor="customer-notes">Account notes</label>
                  <textarea
                    defaultValue={customer?.notes ?? ""}
                    id="customer-notes"
                    maxLength={1000}
                    name="notes"
                    placeholder="Brand guidelines, retainer scope, or key stakeholders..."
                    rows={2}
                  />
                </div>
              </>
            )}
            <div className="form-field">
              <label htmlFor="customer-email">Email address</label>
              <input
                aria-invalid={Boolean(fieldErrors?.email)}
                autoComplete="email"
                defaultValue={customer?.email ?? ""}
                id="customer-email"
                maxLength={254}
                name="email"
                placeholder="name@example.com"
                type="email"
              />
              {fieldErrors?.email && (
                <span className="field-error">{fieldErrors.email}</span>
              )}
            </div>
            <div className="form-field">
              <label htmlFor="customer-phone">Phone number</label>
              <input
                aria-invalid={Boolean(fieldErrors?.phone)}
                autoComplete="tel"
                defaultValue={customer?.phone ?? ""}
                id="customer-phone"
                maxLength={30}
                name="phone"
                placeholder="+1 (555) 000-0000"
                type="tel"
              />
              {fieldErrors?.phone && (
                <span className="field-error">{fieldErrors.phone}</span>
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
                  : isCreating
                    ? "Add customer"
                    : "Save changes"}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
