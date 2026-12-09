"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import {
  deleteCampaignMetricAction,
  saveCampaignMetricAction,
} from "@/app/dashboard/campaign-analytics/actions";
import {
  AGENCY_CHANNELS,
  type CampaignChannelMetric,
} from "@/lib/validations/agency";

type CampaignOption = {
  id: string;
  campaign_number: string;
  name: string;
  client_name: string;
  budget: number;
  spent: number;
  channels: string[];
};

type MetricDialog =
  | { mode: "create" }
  | { mode: "edit"; metric: CampaignChannelMetric }
  | { mode: "delete"; metric: CampaignChannelMetric }
  | null;

const numberFormatter = new Intl.NumberFormat("en-US");
const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

function formatDate(value: string) {
  return dateFormatter.format(new Date(`${value.slice(0, 10)}T12:00:00Z`));
}

export function CampaignAnalytics({
  metrics: initialMetrics,
  campaigns,
  canManage,
  loadError,
}: {
  metrics: CampaignChannelMetric[];
  campaigns: CampaignOption[];
  canManage: boolean;
  loadError: string | null;
}) {
  const router = useRouter();
  const [metrics, setMetrics] = useState<CampaignChannelMetric[]>(initialMetrics);
  const [campaignFilter, setCampaignFilter] = useState("");
  const [channelFilter, setChannelFilter] = useState("");
  const [dialog, setDialog] = useState<MetricDialog>(null);

  const campaignById = useMemo(
    () => new Map(campaigns.map((item) => [item.id, item])),
    [campaigns],
  );

  const filteredMetrics = useMemo(() => {
    return metrics.filter((entry) => {
      if (campaignFilter && entry.campaign_id !== campaignFilter) return false;
      if (channelFilter && entry.channel !== channelFilter) return false;
      return true;
    });
  }, [metrics, campaignFilter, channelFilter]);

  const totals = useMemo(() => {
    return filteredMetrics.reduce(
      (acc, entry) => {
        acc.impressions += Number(entry.impressions);
        acc.reach += Number(entry.reach);
        acc.engagement += Number(entry.engagement);
        acc.clicks += Number(entry.clicks);
        acc.conversions += Number(entry.conversions);
        acc.spend += Number(entry.spend);
        acc.revenue += Number(entry.attributed_revenue);
        return acc;
      },
      {
        impressions: 0,
        reach: 0,
        engagement: 0,
        clicks: 0,
        conversions: 0,
        spend: 0,
        revenue: 0,
      },
    );
  }, [filteredMetrics]);

  const roas = totals.spend > 0 ? totals.revenue / totals.spend : null;
  const ctr =
    totals.impressions > 0 ? (totals.clicks / totals.impressions) * 100 : null;
  const engagementRate =
    totals.reach > 0 ? (totals.engagement / totals.reach) * 100 : null;

  const channelBreakdown = useMemo(() => {
    const map = new Map<
      string,
      {
        channel: string;
        impressions: number;
        reach: number;
        engagement: number;
        clicks: number;
        conversions: number;
        spend: number;
        revenue: number;
        hasManual: boolean;
        hasSynced: boolean;
      }
    >();

    for (const entry of filteredMetrics) {
      const current = map.get(entry.channel) ?? {
        channel: entry.channel,
        impressions: 0,
        reach: 0,
        engagement: 0,
        clicks: 0,
        conversions: 0,
        spend: 0,
        revenue: 0,
        hasManual: false,
        hasSynced: false,
      };
      current.impressions += Number(entry.impressions);
      current.reach += Number(entry.reach);
      current.engagement += Number(entry.engagement);
      current.clicks += Number(entry.clicks);
      current.conversions += Number(entry.conversions);
      current.spend += Number(entry.spend);
      current.revenue += Number(entry.attributed_revenue);
      if (entry.source === "manual") current.hasManual = true;
      if (entry.source === "synced") current.hasSynced = true;
      map.set(entry.channel, current);
    }

    return Array.from(map.values()).sort((a, b) => b.spend - a.spend);
  }, [filteredMetrics]);

  function handleSaved(saved: CampaignChannelMetric) {
    setMetrics((current) => {
      const exists = current.some((item) => item.id === saved.id);
      return exists
        ? current.map((item) => (item.id === saved.id ? saved : item))
        : [saved, ...current];
    });
    setDialog(null);
    router.refresh();
  }

  function handleDeleted(metricId: string) {
    setMetrics((current) => current.filter((item) => item.id !== metricId));
    setDialog(null);
    router.refresh();
  }

  return (
    <section className="settings-page">
      <header className="service-page-header">
        <div>
          <p className="overview-eyebrow">PERFORMANCE REPORTING</p>
          <h1>Campaign Analytics</h1>
          <p className="service-page-subtitle">
            Track impressions, reach, engagement, clicks, conversions, spend,
            and ROAS across marketing channels.
          </p>
        </div>
        {canManage && (
          <button
            className="customer-primary-button"
            disabled={campaigns.length === 0}
            onClick={() => setDialog({ mode: "create" })}
            type="button"
          >
            <span>+</span>
            Record metrics
          </button>
        )}
      </header>

      {loadError && (
        <p className="customer-page-error" role="alert">
          {loadError}
        </p>
      )}

      {canManage && campaigns.length === 0 && (
        <div className="overview-first-data" role="status">
          <strong>Create a campaign before recording analytics.</strong>
          <p>
            Channel performance metrics are linked directly to your agency
            campaigns.
          </p>
          <div>
            <Link href="/dashboard/campaigns">Create campaign</Link>
          </div>
        </div>
      )}

      <div className="analytics-kpi-grid">
        <article className="settings-stat-box">
          <dt>Impressions</dt>
          <dd>{numberFormatter.format(totals.impressions)}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>Reach</dt>
          <dd>{numberFormatter.format(totals.reach)}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>Engagement</dt>
          <dd>
            {numberFormatter.format(totals.engagement)}
            {engagementRate !== null
              ? ` (${engagementRate.toFixed(1)}%)`
              : ""}
          </dd>
        </article>
        <article className="settings-stat-box">
          <dt>Clicks</dt>
          <dd>
            {numberFormatter.format(totals.clicks)}
            {ctr !== null ? ` (${ctr.toFixed(2)}% CTR)` : ""}
          </dd>
        </article>
        <article className="settings-stat-box">
          <dt>Conversions</dt>
          <dd>{numberFormatter.format(totals.conversions)}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>Ad spend</dt>
          <dd>{currencyFormatter.format(totals.spend)}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>ROAS</dt>
          <dd>{roas !== null ? `${roas.toFixed(2)}x` : "—"}</dd>
        </article>
      </div>

      <article className="customers-card">
        <div className="customers-toolbar appointment-toolbar">
          <h2 className="team-section-title">Channel performance</h2>
          <div className="agency-task-filters">
            <select
              aria-label="Filter by campaign"
              className="team-role-select"
              onChange={(event) => setCampaignFilter(event.currentTarget.value)}
              value={campaignFilter}
            >
              <option value="">All campaigns</option>
              {campaigns.map((campaign) => (
                <option key={campaign.id} value={campaign.id}>
                  {campaign.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by channel"
              className="team-role-select"
              onChange={(event) => setChannelFilter(event.currentTarget.value)}
              value={channelFilter}
            >
              <option value="">All channels</option>
              {AGENCY_CHANNELS.map((channel) => (
                <option key={channel} value={channel}>
                  {channel}
                </option>
              ))}
            </select>
          </div>
        </div>

        {channelBreakdown.length === 0 ? (
          <div className="service-empty-state">
            <h2>No performance metrics recorded yet</h2>
            <p>
              Record campaign metrics manually to track impressions, reach,
              clicks, conversions, spend, and ROAS until ad-platform sync is
              connected.
            </p>
          </div>
        ) : (
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Channel</th>
                  <th>Source</th>
                  <th>Impressions</th>
                  <th>Reach</th>
                  <th>Engagement</th>
                  <th>Clicks</th>
                  <th>Conversions</th>
                  <th>Spend</th>
                  <th className="team-actions-col">ROAS</th>
                </tr>
              </thead>
              <tbody>
                {channelBreakdown.map((row) => {
                  const rowRoas =
                    row.spend > 0 ? row.revenue / row.spend : null;
                  return (
                    <tr key={row.channel}>
                      <td>
                        <strong>{row.channel}</strong>
                      </td>
                      <td>
                        <span className="settings-role-pill">
                          {row.hasSynced && !row.hasManual
                            ? "Synced"
                            : row.hasSynced && row.hasManual
                              ? "Mixed"
                              : "Manual"}
                        </span>
                      </td>
                      <td className="team-date-cell">
                        {numberFormatter.format(row.impressions)}
                      </td>
                      <td className="team-date-cell">
                        {numberFormatter.format(row.reach)}
                      </td>
                      <td className="team-date-cell">
                        {numberFormatter.format(row.engagement)}
                      </td>
                      <td className="team-date-cell">
                        {numberFormatter.format(row.clicks)}
                      </td>
                      <td className="team-date-cell">
                        {numberFormatter.format(row.conversions)}
                      </td>
                      <td className="service-price-cell">
                        {currencyFormatter.format(row.spend)}
                      </td>
                      <td className="team-actions-col service-price-cell">
                        {rowRoas !== null ? `${rowRoas.toFixed(2)}x` : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </article>

      {filteredMetrics.length > 0 && (
        <article className="customers-card">
          <div className="customers-toolbar">
            <h2 className="team-section-title">
              Recorded metric entries ({filteredMetrics.length})
            </h2>
          </div>
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Campaign</th>
                  <th>Channel</th>
                  <th>Source</th>
                  <th>Clicks / Conv.</th>
                  <th>Spend / Rev.</th>
                  {canManage && <th className="team-actions-col">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filteredMetrics.map((entry) => {
                  const campaign = campaignById.get(entry.campaign_id);
                  return (
                    <tr key={entry.id}>
                      <td className="team-date-cell">
                        {formatDate(entry.metric_date)}
                      </td>
                      <td>
                        <div className="service-name-cell">
                          <strong>{campaign?.name ?? "Campaign"}</strong>
                          <small>{campaign?.client_name ?? ""}</small>
                        </div>
                      </td>
                      <td className="team-email-cell">{entry.channel}</td>
                      <td>
                        <span className="settings-role-pill">
                          {entry.source === "synced" ? "Synced" : "Manual"}
                        </span>
                      </td>
                      <td className="team-date-cell">
                        {numberFormatter.format(entry.clicks)} /{" "}
                        {numberFormatter.format(entry.conversions)}
                      </td>
                      <td>
                        <div className="service-name-cell">
                          <strong>
                            {currencyFormatter.format(Number(entry.spend))}
                          </strong>
                          <small>
                            Rev{" "}
                            {currencyFormatter.format(
                              Number(entry.attributed_revenue),
                            )}
                          </small>
                        </div>
                      </td>
                      {canManage && (
                        <td className="team-actions-col team-invite-actions">
                          <button
                            className="settings-copy-button"
                            onClick={() =>
                              setDialog({ mode: "edit", metric: entry })
                            }
                            type="button"
                          >
                            Edit
                          </button>
                          <button
                            className="customer-secondary-button team-remove-button"
                            onClick={() =>
                              setDialog({ mode: "delete", metric: entry })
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
        </article>
      )}

      {dialog && (
        <MetricDialogModal
          campaigns={campaigns}
          dialog={dialog}
          onClose={() => setDialog(null)}
          onDeleted={handleDeleted}
          onSaved={handleSaved}
        />
      )}
    </section>
  );
}

function MetricDialogModal({
  dialog,
  campaigns,
  onClose,
  onSaved,
  onDeleted,
}: {
  dialog: Exclude<MetricDialog, null>;
  campaigns: CampaignOption[];
  onClose: () => void;
  onSaved: (metric: CampaignChannelMetric) => void;
  onDeleted: (metricId: string) => void;
}) {
  const isEditing = dialog.mode === "edit";
  const isDeleting = dialog.mode === "delete";
  const existing = "metric" in dialog ? dialog.metric : null;

  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitLock = useRef(false);
  const [error, setError] = useState("");
  const today = new Date().toISOString().slice(0, 10);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitLock.current) return;
    submitLock.current = true;
    setIsSubmitting(true);
    setError("");

    try {
      const formData = new FormData(event.currentTarget);
      const response = await saveCampaignMetricAction(
        isEditing && existing ? existing.id : null,
        formData,
      );
      if (!response.success) {
        setError(response.message);
        return;
      }
      if (response.metric) {
        onSaved(response.metric);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not save metrics.",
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
      const response = await deleteCampaignMetricAction(existing.id);
      if (!response.success) {
        setError(response.message);
        return;
      }
      onDeleted(existing.id);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not delete entry.",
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
        aria-labelledby="metric-dialog-title"
        aria-modal="true"
        className="customer-dialog"
        role="dialog"
      >
        <div className="customer-dialog-heading">
          <div>
            <p className="overview-eyebrow">
              {isDeleting
                ? "REMOVE ENTRY"
                : isEditing
                  ? "EDIT PERFORMANCE METRICS"
                  : "MANUAL METRICS ENTRY"}
            </p>
            <h2 id="metric-dialog-title">
              {isDeleting
                ? "Delete metric entry?"
                : isEditing
                  ? `${existing?.channel} · ${existing?.metric_date}`
                  : "Record campaign metrics"}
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
              Delete the <strong>{existing.channel}</strong> metric entry from{" "}
              <strong>{formatDate(existing.metric_date)}</strong>?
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
                {isSubmitting ? "Deleting..." : "Delete entry"}
              </button>
            </div>
          </div>
        ) : (
          <form className="settings-form" onSubmit={handleSubmit}>
            <div className="service-form-row">
              <div className="form-field">
                <label htmlFor="met-campaign">Campaign</label>
                <select
                  defaultValue={existing?.campaign_id ?? campaigns[0]?.id ?? ""}
                  disabled={isSubmitting}
                  id="met-campaign"
                  name="campaignId"
                  required
                >
                  {campaigns.map((campaign) => (
                    <option key={campaign.id} value={campaign.id}>
                      {campaign.campaign_number} · {campaign.name} (
                      {campaign.client_name})
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label htmlFor="met-channel">Channel</label>
                <select
                  defaultValue={existing?.channel ?? "Social Media"}
                  disabled={isSubmitting}
                  id="met-channel"
                  name="channel"
                  required
                >
                  {AGENCY_CHANNELS.map((channel) => (
                    <option key={channel} value={channel}>
                      {channel}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label htmlFor="met-date">Date</label>
                <input
                  defaultValue={existing?.metric_date ?? today}
                  disabled={isSubmitting}
                  id="met-date"
                  name="metricDate"
                  required
                  type="date"
                />
              </div>
            </div>

            <div className="service-form-row">
              <div className="form-field">
                <label htmlFor="met-impr">Impressions</label>
                <input
                  defaultValue={existing?.impressions ?? 0}
                  disabled={isSubmitting}
                  id="met-impr"
                  min={0}
                  name="impressions"
                  required
                  type="number"
                />
              </div>

              <div className="form-field">
                <label htmlFor="met-reach">Reach</label>
                <input
                  defaultValue={existing?.reach ?? 0}
                  disabled={isSubmitting}
                  id="met-reach"
                  min={0}
                  name="reach"
                  required
                  type="number"
                />
              </div>

              <div className="form-field">
                <label htmlFor="met-eng">Engagement</label>
                <input
                  defaultValue={existing?.engagement ?? 0}
                  disabled={isSubmitting}
                  id="met-eng"
                  min={0}
                  name="engagement"
                  required
                  type="number"
                />
              </div>
            </div>

            <div className="service-form-row">
              <div className="form-field">
                <label htmlFor="met-clicks">Clicks</label>
                <input
                  defaultValue={existing?.clicks ?? 0}
                  disabled={isSubmitting}
                  id="met-clicks"
                  min={0}
                  name="clicks"
                  required
                  type="number"
                />
              </div>

              <div className="form-field">
                <label htmlFor="met-conv">Conversions</label>
                <input
                  defaultValue={existing?.conversions ?? 0}
                  disabled={isSubmitting}
                  id="met-conv"
                  min={0}
                  name="conversions"
                  required
                  type="number"
                />
              </div>
            </div>

            <div className="service-form-row">
              <div className="form-field">
                <label htmlFor="met-spend">Spend (USD)</label>
                <input
                  defaultValue={
                    existing ? Number(existing.spend).toFixed(2) : "0.00"
                  }
                  disabled={isSubmitting}
                  id="met-spend"
                  min={0}
                  name="spend"
                  required
                  step="0.01"
                  type="number"
                />
              </div>

              <div className="form-field">
                <label htmlFor="met-rev">Attributed revenue (USD)</label>
                <input
                  defaultValue={
                    existing
                      ? Number(existing.attributed_revenue).toFixed(2)
                      : "0.00"
                  }
                  disabled={isSubmitting}
                  id="met-rev"
                  min={0}
                  name="attributedRevenue"
                  required
                  step="0.01"
                  type="number"
                />
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="met-notes">Notes</label>
              <input
                defaultValue={existing?.notes ?? ""}
                disabled={isSubmitting}
                id="met-notes"
                maxLength={500}
                name="notes"
                placeholder="e.g. Exported from Meta Ads Manager"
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
                {isSubmitting ? "Saving..." : "Save metrics"}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
