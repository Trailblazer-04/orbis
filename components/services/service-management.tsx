"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import {
  createServiceAction,
  deleteServiceAction,
  updateServiceAction,
} from "@/app/dashboard/services/actions";
import type { Service, ServiceActionResult } from "@/lib/validations/service";

type ServiceDialog =
  | { mode: "create" }
  | { mode: "edit"; service: Service }
  | { mode: "delete"; service: Service }
  | null;

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "INR",
});

function formatDuration(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins === 0 ? `${hours} hr` : `${hours} hr ${mins} min`;
}

export function ServiceManagement({
  services: initialServices,
  canManage,
  loadError,
}: {
  services: Service[];
  canManage: boolean;
  loadError: string | null;
}) {
  const router = useRouter();
  const [services, setServices] = useState<Service[]>(initialServices);
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [dialog, setDialog] = useState<ServiceDialog>(null);

  const categories = useMemo(
    () =>
      Array.from(new Set(services.map((service) => service.category))).sort(
        (a, b) => a.localeCompare(b),
      ),
    [services],
  );

  const filteredServices = useMemo(() => {
    const normalized = searchQuery.trim().toLowerCase();
    return services.filter((service) => {
      const matchesCategory =
        categoryFilter === "all" || service.category === categoryFilter;
      const matchesQuery =
        !normalized ||
        service.name.toLowerCase().includes(normalized) ||
        service.category.toLowerCase().includes(normalized) ||
        (service.description ?? "").toLowerCase().includes(normalized);
      return matchesCategory && matchesQuery;
    });
  }, [services, searchQuery, categoryFilter]);

  const activeCount = services.filter((service) => service.is_active).length;
  const averagePrice =
    services.length > 0
      ? services.reduce((sum, service) => sum + Number(service.price), 0) /
        services.length
      : 0;
  const averageDuration =
    services.length > 0
      ? Math.round(
          services.reduce((sum, service) => sum + service.duration_minutes, 0) /
            services.length,
        )
      : 0;

  function handleSaved(saved: Service) {
    setServices((current) => {
      const exists = current.some((item) => item.id === saved.id);
      return exists
        ? current.map((item) => (item.id === saved.id ? saved : item))
        : [saved, ...current];
    });
    setDialog(null);
    router.refresh();
  }

  function handleDeleted(serviceId: string) {
    setServices((current) => current.filter((item) => item.id !== serviceId));
    setDialog(null);
    router.refresh();
  }

  return (
    <section className="settings-page">
      <header className="service-page-header">
        <div>
          <p className="overview-eyebrow">SERVICE CATALOG</p>
          <h1>Services</h1>
          <p className="service-page-subtitle">
            Define the services your business offers, including pricing and
            session duration.
          </p>
        </div>
        {canManage && (
          <button
            className="customer-primary-button"
            onClick={() => setDialog({ mode: "create" })}
            type="button"
          >
            <span>+</span>
            Add service
          </button>
        )}
      </header>

      {loadError && (
        <p className="customer-page-error" role="alert">
          {loadError}
        </p>
      )}

      <div className="service-summary-strip">
        <article className="settings-stat-box">
          <dt>Total services</dt>
          <dd>{services.length}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>Active offerings</dt>
          <dd>{activeCount}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>Average price</dt>
          <dd>{currencyFormatter.format(averagePrice)}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>Average duration</dt>
          <dd>{averageDuration > 0 ? formatDuration(averageDuration) : "—"}</dd>
        </article>
      </div>

      <article className="customers-card">
        <div className="customers-toolbar service-toolbar">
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
              aria-label="Search services"
              onChange={(event) => setSearchQuery(event.currentTarget.value)}
              placeholder="Search services or categories..."
              type="search"
              value={searchQuery}
            />
          </label>

          <select
            aria-label="Filter by category"
            className="team-role-select"
            onChange={(event) => setCategoryFilter(event.currentTarget.value)}
            value={categoryFilter}
          >
            <option value="all">All categories</option>
            {categories.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </div>

        {filteredServices.length === 0 ? (
          <div className="service-empty-state">
            <h2>
              {services.length === 0
                ? "No services added yet"
                : "No services match your filters"}
            </h2>
            <p>
              {services.length === 0
                ? "Add your first service with its price and duration so you can start scheduling customer appointments."
                : "Try clearing your search or selecting another category."}
            </p>
            {canManage && services.length === 0 && (
              <button
                className="customer-primary-button"
                onClick={() => setDialog({ mode: "create" })}
                type="button"
              >
                Add first service
              </button>
            )}
          </div>
        ) : (
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Service</th>
                  <th>Category</th>
                  <th>Duration</th>
                  <th>Price</th>
                  <th>Status</th>
                  {canManage && <th className="team-actions-col">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filteredServices.map((service) => (
                  <tr key={service.id}>
                    <td>
                      <div className="service-name-cell">
                        <strong>{service.name}</strong>
                        {service.description && (
                          <small>{service.description}</small>
                        )}
                      </div>
                    </td>
                    <td className="team-email-cell">{service.category}</td>
                    <td className="team-date-cell">
                      {formatDuration(service.duration_minutes)}
                    </td>
                    <td className="service-price-cell">
                      {currencyFormatter.format(Number(service.price))}
                    </td>
                    <td>
                      <span
                        className={`settings-role-pill ${
                          service.is_active ? "role-owner" : ""
                        }`}
                      >
                        {service.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    {canManage && (
                      <td className="team-actions-col team-invite-actions">
                        <button
                          className="settings-copy-button"
                          onClick={() => setDialog({ mode: "edit", service })}
                          type="button"
                        >
                          Edit
                        </button>
                        <button
                          className="customer-secondary-button team-remove-button"
                          onClick={() => setDialog({ mode: "delete", service })}
                          type="button"
                        >
                          Delete
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>

      {dialog && (
        <ServiceDialogModal
          dialog={dialog}
          onClose={() => setDialog(null)}
          onDeleted={handleDeleted}
          onSaved={handleSaved}
        />
      )}
    </section>
  );
}

function ServiceDialogModal({
  dialog,
  onClose,
  onSaved,
  onDeleted,
}: {
  dialog: Exclude<ServiceDialog, null>;
  onClose: () => void;
  onSaved: (service: Service) => void;
  onDeleted: (serviceId: string) => void;
}) {
  const isEditing = dialog.mode === "edit";
  const isDeleting = dialog.mode === "delete";
  const existing = "service" in dialog ? dialog.service : null;

  const [isSubmitting, setIsSubmitting] = useState(false);
  const submissionInProgress = useRef(false);
  const [result, setResult] = useState<ServiceActionResult | null>(null);
  const [deleteError, setDeleteError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submissionInProgress.current) return;

    submissionInProgress.current = true;
    setIsSubmitting(true);
    setResult(null);

    try {
      const formData = new FormData(event.currentTarget);
      const response =
        isEditing && existing
          ? await updateServiceAction(existing.id, formData)
          : await createServiceAction(formData);

      setResult(response);
      if (response.success && response.service) {
        onSaved(response.service);
      }
    } catch (error) {
      setResult({
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "We couldn't save this service.",
      });
    } finally {
      submissionInProgress.current = false;
      setIsSubmitting(false);
    }
  }

  async function handleDelete() {
    if (!existing || submissionInProgress.current) return;

    submissionInProgress.current = true;
    setIsSubmitting(true);
    setDeleteError("");

    try {
      const response = await deleteServiceAction(existing.id);
      if (!response.success) {
        setDeleteError(
          response.message ?? "We couldn't delete this service.",
        );
        return;
      }
      onDeleted(existing.id);
    } catch (error) {
      setDeleteError(
        error instanceof Error
          ? error.message
          : "We couldn't delete this service.",
      );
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
        aria-labelledby="service-dialog-title"
        aria-modal="true"
        className="customer-dialog"
        role="dialog"
      >
        <div className="customer-dialog-heading">
          <div>
            <p className="overview-eyebrow">
              {isDeleting
                ? "REMOVE SERVICE"
                : isEditing
                  ? "EDIT SERVICE"
                  : "NEW SERVICE"}
            </p>
            <h2 id="service-dialog-title">
              {isDeleting
                ? "Delete service?"
                : isEditing
                  ? existing?.name
                  : "Add service"}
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
              Permanently delete <strong>{existing.name}</strong> from your
              service catalog?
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
                {isSubmitting ? "Deleting..." : "Delete service"}
              </button>
            </div>
          </div>
        ) : (
          <form className="settings-form" onSubmit={handleSubmit}>
            <div className="form-field">
              <label htmlFor="service-name">Service name</label>
              <input
                defaultValue={existing?.name ?? ""}
                disabled={isSubmitting}
                id="service-name"
                maxLength={120}
                minLength={2}
                name="name"
                placeholder="e.g. Haircut & Styling, AC Maintenance"
                required
              />
              {fieldErrors?.name && (
                <span className="field-error">{fieldErrors.name}</span>
              )}
            </div>

            <div className="service-form-row">
              <div className="form-field">
                <label htmlFor="service-category">Category</label>
                <input
                  defaultValue={existing?.category ?? ""}
                  disabled={isSubmitting}
                  id="service-category"
                  maxLength={60}
                  name="category"
                  placeholder="e.g. Hair, Repair, Coaching"
                  required
                />
                {fieldErrors?.category && (
                  <span className="field-error">{fieldErrors.category}</span>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="service-duration">Duration (minutes)</label>
                <input
                  defaultValue={existing?.duration_minutes ?? 45}
                  disabled={isSubmitting}
                  id="service-duration"
                  max={1440}
                  min={5}
                  name="durationMinutes"
                  required
                  type="number"
                />
                {fieldErrors?.durationMinutes && (
                  <span className="field-error">
                    {fieldErrors.durationMinutes}
                  </span>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="service-price">Price (INR)</label>
                <input
                  defaultValue={
                    existing ? Number(existing.price).toFixed(2) : ""
                  }
                  disabled={isSubmitting}
                  id="service-price"
                  min={0}
                  name="price"
                  placeholder="0.00"
                  required
                  step="0.01"
                  type="number"
                />
                {fieldErrors?.price && (
                  <span className="field-error">{fieldErrors.price}</span>
                )}
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="service-description">Description</label>
              <textarea
                defaultValue={existing?.description ?? ""}
                disabled={isSubmitting}
                id="service-description"
                maxLength={1000}
                name="description"
                placeholder="What is included in this service?"
                rows={3}
              />
              {fieldErrors?.description && (
                <span className="field-error">{fieldErrors.description}</span>
              )}
            </div>

            <label className="module-toggle">
              <input
                defaultChecked={existing ? existing.is_active : true}
                disabled={isSubmitting}
                name="isActive"
                type="checkbox"
              />
              <span>Available for new bookings</span>
            </label>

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
                    : "Add service"}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
