"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { saveCampaignAction } from "@/app/dashboard/campaigns/actions";
import {
  AGENCY_CHANNELS,
  type Campaign,
  type CampaignStatus,
} from "@/lib/validations/agency";
import type { TaskStatus } from "@/lib/validations/consulting";

type ClientOption = { id: string; label: string };
type StaffOption = { userId: string; name: string };
type CampaignTaskProgress = {
  id: string;
  campaign_id: string;
  status: TaskStatus;
};

type CampaignDialog =
  | { mode: "create" }
  | { mode: "edit"; campaign: Campaign }
  | null;

type FilterTab =
  | "all"
  | "active"
  | "planning"
  | "delayed"
  | "paused"
  | "completed";

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "INR",
});

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const statusLabels: Record<CampaignStatus, string> = {
  planning: "Planning",
  active: "Active",
  paused: "Paused",
  completed: "Completed",
  cancelled: "Cancelled",
};

function formatDate(value: string) {
  return dateFormatter.format(new Date(`${value.slice(0, 10)}T12:00:00Z`));
}

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

export function CampaignManagement({
  campaigns: initialCampaigns,
  tasks,
  clients,
  staff,
  canManage,
  loadError,
}: {
  campaigns: Campaign[];
  tasks: CampaignTaskProgress[];
  clients: ClientOption[];
  staff: StaffOption[];
  canManage: boolean;
  loadError: string | null;
}) {
  const router = useRouter();
  const [campaigns, setCampaigns] = useState<Campaign[]>(initialCampaigns);
  const [filterTab, setFilterTab] = useState<FilterTab>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [dialog, setDialog] = useState<CampaignDialog>(null);

  const today = todayIsoDate();
  const staffById = useMemo(
    () => new Map(staff.map((member) => [member.userId, member.name])),
    [staff],
  );

  const taskStatsByCampaign = useMemo(() => {
    const map = new Map<string, { total: number; done: number }>();
    for (const task of tasks) {
      const current = map.get(task.campaign_id) ?? { total: 0, done: 0 };
      current.total += 1;
      if (task.status === "done") current.done += 1;
      map.set(task.campaign_id, current);
    }
    return map;
  }, [tasks]);

  const isDelayed = (item: Campaign) =>
    (item.status === "planning" ||
      item.status === "active" ||
      item.status === "paused") &&
    item.deadline < today;

  const filteredCampaigns = useMemo(() => {
    const normalized = searchQuery.trim().toLowerCase();
    return campaigns.filter((item) => {
      if (filterTab === "delayed") {
        if (!isDelayed(item)) return false;
      } else if (filterTab !== "all" && item.status !== filterTab) {
        return false;
      }

      if (!normalized) return true;
      const leadName = item.lead_id ? staffById.get(item.lead_id) ?? "" : "";
      return (
        item.campaign_number.toLowerCase().includes(normalized) ||
        item.name.toLowerCase().includes(normalized) ||
        item.client_name.toLowerCase().includes(normalized) ||
        leadName.toLowerCase().includes(normalized) ||
        item.channels.some((ch) => ch.toLowerCase().includes(normalized))
      );
    });
  }, [campaigns, filterTab, searchQuery, staffById, today]);

  const activeCount = campaigns.filter((item) => item.status === "active").length;
  const planningCount = campaigns.filter(
    (item) => item.status === "planning",
  ).length;
  const delayedCount = campaigns.filter(isDelayed).length;
  const totalBudget = campaigns
    .filter((item) => item.status !== "cancelled")
    .reduce((sum, item) => sum + Number(item.budget), 0);

  function handleSaved(saved: Campaign) {
    setCampaigns((current) => {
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
          <p className="overview-eyebrow">AGENCY WORK</p>
          <h1>Campaigns</h1>
          <p className="service-page-subtitle">
            Plan client campaigns, channels, budgets, deadlines, and assigned
            leads.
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
            New campaign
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
          <strong>Add an agency client before launching a campaign.</strong>
          <p>
            Every campaign is linked to a client account in Orbis.
          </p>
          <div>
            <Link href="/dashboard/customers">Add agency clients</Link>
          </div>
        </div>
      )}

      <div className="service-summary-strip">
        <article className="settings-stat-box">
          <dt>Ongoing campaigns</dt>
          <dd>{activeCount}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>In planning</dt>
          <dd>{planningCount}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>Past deadline</dt>
          <dd>{delayedCount}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>Active budgets</dt>
          <dd>{currencyFormatter.format(totalBudget)}</dd>
        </article>
      </div>

      <article className="customers-card">
        <div className="customers-toolbar appointment-toolbar">
          <div className="appointment-filter-tabs" role="tablist">
            {(
              [
                ["all", "All"],
                ["active", "Active"],
                ["planning", "Planning"],
                ["delayed", "Delayed"],
                ["paused", "Paused"],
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
              aria-label="Search campaigns"
              onChange={(event) => setSearchQuery(event.currentTarget.value)}
              placeholder="Search campaign, client, or channel..."
              type="search"
              value={searchQuery}
            />
          </label>
        </div>

        {filteredCampaigns.length === 0 ? (
          <div className="service-empty-state">
            <h2>
              {campaigns.length === 0
                ? "No campaigns created yet"
                : "No campaigns match your filters"}
            </h2>
            <p>
              {campaigns.length === 0
                ? "Create your first client campaign to organize channels, budgets, and team tasks."
                : "Try switching status tabs or clearing your search."}
            </p>
          </div>
        ) : (
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Campaign</th>
                  <th>Client</th>
                  <th>Channels</th>
                  <th>Lead</th>
                  <th>Deadline</th>
                  <th>Tasks</th>
                  <th>Budget</th>
                  <th>Status</th>
                  {canManage && <th className="team-actions-col">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filteredCampaigns.map((item) => {
                  const delayed = isDelayed(item);
                  const stats = taskStatsByCampaign.get(item.id) ?? {
                    total: 0,
                    done: 0,
                  };
                  const leadName = item.lead_id
                    ? staffById.get(item.lead_id) ?? "Team member"
                    : "Unassigned";

                  return (
                    <tr key={item.id}>
                      <td>
                        <div className="service-name-cell">
                          <strong>{item.name}</strong>
                          <small>
                            {item.campaign_number}
                            {item.objective ? ` · ${item.objective}` : ""}
                          </small>
                        </div>
                      </td>
                      <td className="team-email-cell">{item.client_name}</td>
                      <td>
                        <div className="agency-channel-list">
                          {item.channels.length === 0 ? (
                            <span className="muted-value">—</span>
                          ) : (
                            item.channels.slice(0, 3).map((ch) => (
                              <span className="agency-channel-chip" key={ch}>
                                {ch}
                              </span>
                            ))
                          )}
                          {item.channels.length > 3 && (
                            <span className="agency-channel-chip">
                              +{item.channels.length - 3}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="team-email-cell">{leadName}</td>
                      <td className="team-date-cell">
                        <div>{formatDate(item.deadline)}</div>
                        {delayed && (
                          <small className="consulting-overdue-text">
                            Past deadline
                          </small>
                        )}
                      </td>
                      <td className="team-date-cell">
                        <Link
                          className="settings-inline-link"
                          href={`/dashboard/campaign-tasks?campaign=${item.id}`}
                        >
                          {stats.total > 0
                            ? `${stats.done}/${stats.total} done`
                            : "Add tasks"}
                        </Link>
                      </td>
                      <td>
                        <div className="service-name-cell">
                          <strong>
                            {currencyFormatter.format(Number(item.budget))}
                          </strong>
                          <small>
                            Spent {currencyFormatter.format(Number(item.spent))}
                          </small>
                        </div>
                      </td>
                      <td>
                        <span
                          className={`consulting-status-pill status-${item.status === "planning" ? "upcoming" : item.status === "paused" ? "on_hold" : item.status}`}
                        >
                          {statusLabels[item.status]}
                        </span>
                      </td>
                      {canManage && (
                        <td className="team-actions-col">
                          <button
                            className="settings-copy-button"
                            onClick={() =>
                              setDialog({ mode: "edit", campaign: item })
                            }
                            type="button"
                          >
                            Edit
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
        <CampaignDialogModal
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

function CampaignDialogModal({
  dialog,
  clients,
  staff,
  onClose,
  onSaved,
}: {
  dialog: Exclude<CampaignDialog, null>;
  clients: ClientOption[];
  staff: StaffOption[];
  onClose: () => void;
  onSaved: (campaign: Campaign) => void;
}) {
  const isEditing = dialog.mode === "edit";
  const existing = "campaign" in dialog ? dialog.campaign : null;
  const [selectedChannels, setSelectedChannels] = useState<string[]>(
    existing?.channels ?? ["Social Media"],
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitLock = useRef(false);
  const [error, setError] = useState("");
  const today = todayIsoDate();

  function toggleChannel(channel: string) {
    setSelectedChannels((current) =>
      current.includes(channel)
        ? current.filter((item) => item !== channel)
        : [...current, channel],
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitLock.current) return;

    submitLock.current = true;
    setIsSubmitting(true);
    setError("");

    try {
      const formData = new FormData(event.currentTarget);
      formData.delete("channels");
      for (const channel of selectedChannels) {
        formData.append("channels", channel);
      }

      const response = await saveCampaignAction(
        isEditing && existing ? existing.id : null,
        formData,
      );
      if (!response.success) {
        setError(response.message);
        return;
      }
      if (response.campaign) {
        onSaved(response.campaign);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not save campaign.",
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
        aria-labelledby="campaign-dialog-title"
        aria-modal="true"
        className="customer-dialog"
        role="dialog"
      >
        <div className="customer-dialog-heading">
          <div>
            <p className="overview-eyebrow">
              {isEditing ? existing?.campaign_number : "NEW CAMPAIGN"}
            </p>
            <h2 id="campaign-dialog-title">
              {isEditing ? existing?.name : "Create campaign"}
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
          <div className="service-form-row">
            <div className="form-field">
              <label htmlFor="cmp-client">Client</label>
              <select
                defaultValue={existing?.customer_id ?? ""}
                disabled={isSubmitting}
                id="cmp-client"
                name="customerId"
                required
              >
                <option value="">Select a client</option>
                {clients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="cmp-lead">Campaign lead</label>
              <select
                defaultValue={existing?.lead_id ?? ""}
                disabled={isSubmitting}
                id="cmp-lead"
                name="leadId"
              >
                <option value="">Unassigned</option>
                {staff.map((member) => (
                  <option key={member.userId} value={member.userId}>
                    {member.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="cmp-name">Campaign name</label>
            <input
              defaultValue={existing?.name ?? ""}
              disabled={isSubmitting}
              id="cmp-name"
              maxLength={140}
              minLength={2}
              name="name"
              placeholder="e.g. Spring Product Launch"
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="cmp-objective">Objective</label>
            <input
              defaultValue={existing?.objective ?? ""}
              disabled={isSubmitting}
              id="cmp-objective"
              maxLength={500}
              name="objective"
              placeholder="e.g. Drive 25% increase in qualified demo leads"
            />
          </div>

          <div className="form-field">
            <label>Marketing channels</label>
            <div className="agency-channel-picker">
              {AGENCY_CHANNELS.map((channel) => {
                const selected = selectedChannels.includes(channel);
                return (
                  <button
                    aria-pressed={selected}
                    className={`appointment-tab${selected ? " is-active" : ""}`}
                    disabled={isSubmitting}
                    key={channel}
                    onClick={() => toggleChannel(channel)}
                    type="button"
                  >
                    {channel}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="service-form-row">
            <div className="form-field">
              <label htmlFor="cmp-start">Start date</label>
              <input
                defaultValue={existing?.start_date ?? today}
                disabled={isSubmitting}
                id="cmp-start"
                name="startDate"
                required
                type="date"
              />
            </div>

            <div className="form-field">
              <label htmlFor="cmp-deadline">Deadline</label>
              <input
                defaultValue={existing?.deadline ?? today}
                disabled={isSubmitting}
                id="cmp-deadline"
                name="deadline"
                required
                type="date"
              />
            </div>

            <div className="form-field">
              <label htmlFor="cmp-status">Status</label>
              <select
                defaultValue={existing?.status ?? "active"}
                disabled={isSubmitting}
                id="cmp-status"
                name="status"
              >
                <option value="planning">Planning</option>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </div>

          <div className="service-form-row">
            <div className="form-field">
              <label htmlFor="cmp-budget">Budget (INR)</label>
              <input
                defaultValue={
                  existing ? Number(existing.budget).toFixed(2) : "0.00"
                }
                disabled={isSubmitting}
                id="cmp-budget"
                min={0}
                name="budget"
                required
                step="0.01"
                type="number"
              />
            </div>

            <div className="form-field">
              <label htmlFor="cmp-spent">Amount spent</label>
              <input
                defaultValue={
                  existing ? Number(existing.spent).toFixed(2) : "0.00"
                }
                disabled={isSubmitting}
                id="cmp-spent"
                min={0}
                name="spent"
                required
                step="0.01"
                type="number"
              />
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="cmp-notes">Creative brief &amp; notes</label>
            <textarea
              defaultValue={existing?.notes ?? ""}
              disabled={isSubmitting}
              id="cmp-notes"
              maxLength={1000}
              name="notes"
              placeholder="Target audience, key messaging, or deliverables..."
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
                  : "Create campaign"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
