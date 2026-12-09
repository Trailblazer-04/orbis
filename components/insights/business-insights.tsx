"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import {
  decideBusinessInsightAction,
  generateBusinessInsights,
} from "@/app/dashboard/insights/actions";
import { DashboardIcon } from "@/components/dashboard/dashboard-icon";
import type {
  BusinessInsight,
  BusinessInsightAction,
  InsightReport,
} from "@/lib/validations/insight";

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

const numberFormatter = new Intl.NumberFormat("en-US");

const priorityLabels: Record<BusinessInsight["priority"], string> = {
  high: "Needs attention",
  medium: "Worth reviewing",
  positive: "Opportunity",
};

const actionLinks: Record<
  string,
  { href: string; label: string }
> = {
  receive_stock: { href: "/dashboard/inventory", label: "View inventory" },
  review_inventory: { href: "/dashboard/inventory", label: "Open inventory" },
  review_orders: { href: "/dashboard/orders", label: "Review orders" },
  review_products: { href: "/dashboard/products", label: "Review products" },
  review_customers: { href: "/dashboard/customers", label: "Review customers" },
  review_appointments: {
    href: "/dashboard/appointments",
    label: "Review appointments",
  },
  review_services: { href: "/dashboard/services", label: "Review services" },
  review_team: { href: "/dashboard/team", label: "Review team" },
  review_engagements: {
    href: "/dashboard/engagements",
    label: "Review engagements",
  },
  review_tasks: { href: "/dashboard/tasks", label: "Review tasks" },
  review_campaigns: {
    href: "/dashboard/campaigns",
    label: "Review campaigns",
  },
  review_campaign_tasks: {
    href: "/dashboard/campaign-tasks",
    label: "Review campaign tasks",
  },
  review_production: {
    href: "/dashboard/production",
    label: "Review production orders",
  },
  review_quality_control: {
    href: "/dashboard/quality-control",
    label: "Review quality control",
  },
  review_procurement: {
    href: "/dashboard/procurement",
    label: "Review procurement",
  },
  review_production_costing: {
    href: "/dashboard/production-costing",
    label: "Review production costing",
  },
  review_workforce_machines: {
    href: "/dashboard/workforce-machines",
    label: "Review workforce & machines",
  },
  review_bom: {
    href: "/dashboard/bom",
    label: "Review bill of materials",
  },
  review_fulfillment: {
    href: "/dashboard/fulfillment",
    label: "Review shipping & fulfillment",
  },
  review_returns: {
    href: "/dashboard/returns",
    label: "Review returns & refunds",
  },
};

function formatDate(value: string) {
  return dateFormatter.format(new Date(value));
}

function getActionStatusLabel(action: BusinessInsightAction) {
  if (action.status === "rejected") return "Rejected";
  if (action.status === "approved" && action.applied_at) {
    return "Approved · stock received";
  }
  if (action.status === "approved") return "Approved · follow-up logged";
  return "Awaiting owner approval";
}

function InsightCard({
  insight,
  action,
  canReview,
  onDecide,
  pending,
}: {
  insight: BusinessInsight;
  action: BusinessInsightAction | undefined;
  canReview: boolean;
  onDecide: (
    actionId: string,
    decision: "approved" | "rejected",
  ) => Promise<void>;
  pending: boolean;
}) {
  const actionLink = actionLinks[insight.action_type] ?? {
    href: "/dashboard",
    label: "Open dashboard",
  };
  const isPending = action?.status === "pending";

  return (
    <article className={`insight-card insight-card-${insight.priority}`}>
      <div className="insight-card-top">
        <span className={`insight-priority insight-priority-${insight.priority}`}>
          {priorityLabels[insight.priority]}
        </span>
        <span className="insight-kind">
          {insight.kind.replaceAll("_", " ")}
        </span>
      </div>
      <h2>{insight.title}</h2>
      <p className="insight-finding">{insight.finding}</p>
      <div className="insight-recommendation">
        <strong>Recommended next step</strong>
        <p>{insight.recommendation}</p>
      </div>
      <div className="insight-action-box">
        <div>
          <strong>{insight.action_title}</strong>
          <span>
            {action ? getActionStatusLabel(action) : "Action history unavailable"}
          </span>
        </div>
        {isPending && canReview && action && (
          <div className="insight-action-buttons">
            <button
              className="insight-approve-button"
              disabled={pending}
              onClick={() => void onDecide(action.id, "approved")}
              type="button"
            >
              Approve
            </button>
            <button
              className="insight-reject-button"
              disabled={pending}
              onClick={() => void onDecide(action.id, "rejected")}
              type="button"
            >
              Reject
            </button>
          </div>
        )}
        {isPending && !canReview && (
          <span className="insight-owner-note">Owner approval required</span>
        )}
        {action?.status === "approved" &&
          action.action_type !== "receive_stock" && (
            <Link className="insight-follow-up-link" href={actionLink.href}>
              {actionLink.label} <span aria-hidden="true">→</span>
            </Link>
          )}
        {action?.status === "rejected" && (
          <span className="insight-rejected-note">No business data changed</span>
        )}
      </div>
    </article>
  );
}

export function BusinessInsights({
  latestReport,
  insights,
  reports,
  actions,
  canGenerate,
  canReview,
}: {
  latestReport: InsightReport | null;
  insights: BusinessInsight[];
  reports: InsightReport[];
  actions: BusinessInsightAction[];
  canGenerate: boolean;
  canReview: boolean;
}) {
  const router = useRouter();
  const [isGenerating, setIsGenerating] = useState(false);
  const [pendingActionId, setPendingActionId] = useState<string | null>(null);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const generateLock = useRef(false);
  const actionLock = useRef(false);
  const actionsByInsight = new Map(
    actions.map((action) => [action.insight_id, action]),
  );
  const selectedReport =
    reports.find((report) => report.id === selectedReportId) ?? latestReport;
  const selectedInsights = selectedReport
    ? insights.filter((insight) => insight.report_id === selectedReport.id)
    : [];

  async function generate() {
    if (generateLock.current) return;
    generateLock.current = true;
    setIsGenerating(true);
    setError(null);
    setMessage(null);
    try {
      const result = await generateBusinessInsights();
      if (!result.success) {
        setError(result.message);
        return;
      }
      setSelectedReportId(result.reportId ?? null);
      setMessage(result.message);
      router.refresh();
    } catch {
      setError("Insights could not be generated. Please try again.");
    } finally {
      generateLock.current = false;
      setIsGenerating(false);
    }
  }

  async function decide(
    actionId: string,
    decision: "approved" | "rejected",
  ) {
    if (actionLock.current) return;
    actionLock.current = true;
    setPendingActionId(actionId);
    setError(null);
    setMessage(null);
    try {
      const result = await decideBusinessInsightAction(actionId, decision);
      if (!result.success) {
        setError(result.message);
        return;
      }
      setMessage(result.message);
      router.refresh();
    } catch {
      setError("The action could not be recorded. Please refresh and try again.");
    } finally {
      actionLock.current = false;
      setPendingActionId(null);
    }
  }

  return (
    <section aria-labelledby="insights-title" className="business-insights-page">
      <header className="business-insights-heading">
        <div>
          <p className="overview-eyebrow">BUSINESS INTELLIGENCE</p>
          <h1 id="insights-title">Insights &amp; Action Center</h1>
          <p>
            Evidence from your orders, customers, products, and stock—reviewed
            before any suggested action is applied. Reports refresh daily at
            06:00 UTC, and admins can also run an analysis on demand.
          </p>
        </div>
        {canGenerate && (
          <button
            className="customer-primary-button"
            disabled={isGenerating}
            onClick={() => void generate()}
            type="button"
          >
            <span aria-hidden="true">✦</span>
            {isGenerating ? "Analyzing business data…" : "Generate fresh insights"}
          </button>
        )}
      </header>

      <div className="insights-data-note">
        <DashboardIcon name="insights" />
        <p>
          Findings use completed-month revenue, non-cancelled orders, and recorded
          stock movements. The AI only prioritizes computed findings; it cannot
          create figures or execute actions.
        </p>
      </div>

      {message && (
        <p aria-live="polite" className="insights-feedback">
          {message}
        </p>
      )}
      {error && (
        <p aria-live="assertive" className="customer-page-error">
          {error}
        </p>
      )}

      {selectedReport ? (
        <>
          <div className="insights-report-meta">
            <div>
              <span className="insights-live-dot" />
              <strong>
                {selectedReport.id === latestReport?.id
                  ? "Latest analysis"
                  : "Saved analysis"}
              </strong>
              <span>{formatDate(selectedReport.created_at)}</span>
              <span>
                {selectedReport.scheduled_for ? "Scheduled daily" : "On demand"}
              </span>
            </div>
          </div>

          {selectedInsights.length > 0 ? (
            <div className="insight-card-grid">
              {selectedInsights.map((insight) => {
                const action = actionsByInsight.get(insight.id);
                return (
                  <InsightCard
                    action={action}
                    canReview={canReview}
                    insight={insight}
                    key={insight.id}
                    onDecide={decide}
                    pending={pendingActionId !== null}
                  />
                );
              })}
            </div>
          ) : (
            <div className="insights-empty-card">
              <span className="insights-empty-icon">
                <DashboardIcon name="insights" />
              </span>
              <h2>No priority signals found</h2>
              <p>
                The current data did not meet the conditions for the available
                sales, customer, product, or inventory insights.
              </p>
            </div>
          )}
        </>
      ) : (
        <div className="insights-empty-card insights-first-run">
          <span className="insights-empty-icon">
            <DashboardIcon name="insights" />
          </span>
          <h2>Your first data-backed review</h2>
          <p>
            Generate an analysis from this business&apos;s real orders, customer
            activity, best sellers, and stock levels. No sample statistics are
            used.
          </p>
          {canGenerate && (
            <button
              className="customer-primary-button"
              disabled={isGenerating}
              onClick={() => void generate()}
              type="button"
            >
              {isGenerating ? "Analyzing business data…" : "Analyze my business"}
            </button>
          )}
        </div>
      )}

      <div className="insights-history-grid">
        <section aria-labelledby="insight-history-title" className="insights-history-card">
          <div className="insights-section-heading">
            <div>
              <h2 id="insight-history-title">Analysis history</h2>
              <p>Saved snapshots of previous business reviews</p>
            </div>
            <span>{reports.length}</span>
          </div>
          {reports.length > 0 ? (
            <ul className="insights-history-list">
              {reports.map((report) => (
                <li key={report.id}>
                  <button
                    aria-current={selectedReport?.id === report.id ? "true" : undefined}
                    className="insights-history-select"
                    onClick={() => setSelectedReportId(report.id)}
                    type="button"
                  >
                    <span className="insights-history-mark">
                      <DashboardIcon name="insights" />
                    </span>
                    <span className="insights-history-copy">
                      <strong>
                        {report.insight_count}{" "}
                        {report.insight_count === 1 ? "insight" : "insights"}
                      </strong>
                      <time dateTime={report.created_at}>
                        {formatDate(report.created_at)}
                      </time>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="insights-history-empty">
              Generated reports will appear here.
            </p>
          )}
        </section>

        <section aria-labelledby="action-history-title" className="insights-history-card">
          <div className="insights-section-heading">
            <div>
              <h2 id="action-history-title">Action history</h2>
              <p>Owner decisions and approved inventory receipts</p>
            </div>
            <span>{actions.length}</span>
          </div>
          {actions.length > 0 ? (
            <ul className="insights-action-history-list">
              {actions.slice(0, 8).map((action) => (
                <li key={action.id}>
                  <div>
                    <strong>{action.title}</strong>
                    <time dateTime={action.created_at}>
                      {formatDate(action.reviewed_at ?? action.created_at)}
                    </time>
                  </div>
                  <span
                    className={`insight-history-status insight-history-status-${action.status}`}
                  >
                    {action.status}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="insights-history-empty">
              Approvals and rejections will be recorded here.
            </p>
          )}
          {actions.length > 0 && (
            <p className="insights-history-footnote">
              Showing {Math.min(actions.length, 8)} of{" "}
              {numberFormatter.format(actions.length)} recent actions
            </p>
          )}
        </section>
      </div>

      <p className="insights-approval-note">
        Approving a stock receipt updates product stock and writes an inventory
        movement. Approving other recommendations records your decision and
        opens the relevant Orbis module; it does not message customers or alter
        orders automatically.
      </p>
    </section>
  );
}
