"use client";

import Link from "next/link";
import { useState } from "react";
import { DashboardIcon } from "@/components/dashboard/dashboard-icon";

type PreviewKey =
  | "ecommerce"
  | "restaurant"
  | "services"
  | "consulting"
  | "agency"
  | "manufacturing";

type NavViewSpec = {
  kpis: { label: string; value: string; note: string }[];
  workflowTitle: string;
  rows: { title: string; badge: string }[];
  aiTitle: string;
  aiFinding: string;
  aiAction: string;
};

type PreviewSpec = NavViewSpec & {
  label: string;
  workspace: string;
  nav: string[];
};

const previewData: Record<PreviewKey, PreviewSpec> = {
  ecommerce: {
    label: "E-commerce",
    workspace: "Velvet & Oak Store",
    nav: [
      "Overview",
      "AI Command Center",
      "Storefront",
      "Orders",
      "Fulfillment",
      "Payments",
      "Returns",
    ],
    kpis: [
      { label: "30d Net Revenue", value: "₹48,920", note: "+18.4% vs prior period" },
      { label: "Storefront Orders", value: "312", note: "97.4% fulfilled on time" },
      { label: "Razorpay + Sandbox", value: "₹46,180", note: "0 failed webhooks" },
    ],
    workflowTitle: "Live Fulfillment & Return Queue",
    rows: [
      { title: "ORD-10482 · Express Shipping · Packed", badge: "Shipped" },
      { title: "ORD-10479 · Razorpay Captured · ₹214.00", badge: "Paid" },
      { title: "RET-10024 · Size Exchange · Restock Ready", badge: "Approved" },
    ],
    aiTitle: "E-commerce AI Insight",
    aiFinding:
      "3 top-selling SKUs will hit low-stock threshold within 5 days at current storefront velocity.",
    aiAction: "Flagged for reorder before weekend promotion",
  },
  restaurant: {
    label: "Restaurant",
    workspace: "Saffron Table Kitchen",
    nav: [
      "Overview",
      "AI Command Center",
      "Orders & Kitchen",
      "Tables & Reservations",
      "Restaurant Services",
      "Kitchen Stock & Recipes",
    ],
    kpis: [
      { label: "Today's Covers", value: "148", note: "14 of 18 tables occupied" },
      { label: "Avg Prep Time", value: "13 min", note: "Within 15m SLA target" },
      { label: "Gross Margin", value: "68.2%", note: "Recipe BOM tracked" },
    ],
    workflowTitle: "Active Kitchen & Table Flow",
    rows: [
      { title: "Table 07 · Dine-in · 4 Guests · Mains Fired", badge: "Preparing" },
      { title: "ORD-20194 · Takeaway · Ready for Pickup", badge: "Ready" },
      { title: "RES-8841 · 7:30 PM · Party of 6 Confirmed", badge: "Seated" },
    ],
    aiTitle: "Kitchen & Menu AI Insight",
    aiFinding:
      "Truffle Pasta prep time rose 24% during dinner rush while Saffron Broth stock dropped below par.",
    aiAction: "Suggests prep-station rebalance & supplier PO",
  },
  services: {
    label: "Services",
    workspace: "Studio North Salon",
    nav: [
      "Overview",
      "AI Command Center",
      "Appointments",
      "Services Catalog",
      "Customers",
      "Team",
    ],
    kpis: [
      { label: "Weekly Bookings", value: "94", note: "0 double-booking conflicts" },
      { label: "Completion Rate", value: "93.6%", note: "Automated overlap guard" },
      { label: "Repeat Clients", value: "64%", note: "+9% month-over-month" },
    ],
    workflowTitle: "Today's Appointment Schedule",
    rows: [
      { title: "10:30 AM · Full Consultation (60m) · Maya K.", badge: "Confirmed" },
      { title: "12:00 PM · Precision Cut & Care (45m) · Liam R.", badge: "In Progress" },
      { title: "02:15 PM · Maintenance Package (90m) · Priya S.", badge: "Upcoming" },
    ],
    aiTitle: "Service Retention AI Insight",
    aiFinding:
      "11 high-value clients have not rebooked in 45+ days; Thursday afternoon utilization is 42%.",
    aiAction: "Recommends targeted re-engagement outreach",
  },
  consulting: {
    label: "Consulting",
    workspace: "Apex Advisory Group",
    nav: [
      "Overview",
      "AI Command Center",
      "Clients",
      "Engagements",
      "Deliverables & Tasks",
      "Invoices",
    ],
    kpis: [
      { label: "Active Engagements", value: "12", note: "3 milestones due this week" },
      { label: "Deliverables Approved", value: "28", note: "92% completed on schedule" },
      { label: "Outstanding Invoices", value: "₹18,400", note: "2 partial payments logged" },
    ],
    workflowTitle: "Engagements & Billing Milestones",
    rows: [
      { title: "ENG-402 · Supply Chain Audit · Phase 2", badge: "Active" },
      { title: "INV-1091 · ₹12,500 · ₹7,500 Received", badge: "Partial" },
      { title: "TASK-88 · Executive Deck Review · Due Fri", badge: "In Review" },
    ],
    aiTitle: "Advisory AI Insight",
    aiFinding:
      "Engagement ENG-402 has 3 deliverables awaiting sign-off ahead of Friday's milestone invoice.",
    aiAction: "Alerts partner to review deliverables & milestone billing",
  },
  agency: {
    label: "Marketing Agency",
    workspace: "Pulse Creative Lab",
    nav: [
      "Overview",
      "AI Command Center",
      "Campaigns",
      "Deliverables",
      "Content Calendar",
      "Campaign Analytics",
    ],
    kpis: [
      { label: "Active Campaigns", value: "16", note: "Across 9 retainer clients" },
      { label: "Client Approvals", value: "24", note: "Versioned review links" },
      { label: "Blended ROAS", value: "4.2x", note: "Tracked across 5 channels" },
    ],
    workflowTitle: "Creative Deliverables & Content Pipeline",
    rows: [
      { title: "Q4 Launch Reel v3 · Client Review Portal", badge: "Approved" },
      { title: "Paid Social Carousel · Revisions Requested", badge: "In Progress" },
      { title: "Product Teaser Post · Scheduled Dec 14", badge: "Scheduled" },
    ],
    aiTitle: "Agency Operations AI Insight",
    aiFinding:
      "Holiday Paid Search campaign is at 91% budget spend with 9 days remaining and 2 overdue tasks.",
    aiAction: "Recommends pacing adjustment & task reassignment",
  },
  manufacturing: {
    label: "Manufacturing",
    workspace: "Forge Precision Works",
    nav: [
      "Overview",
      "AI Command Center",
      "Bill of Materials",
      "Production Orders",
      "Quality Control",
      "Procurement",
      "Costing & Machines",
    ],
    kpis: [
      { label: "Active Production", value: "9 Orders", note: "1,450 units scheduled" },
      { label: "QC Pass Rate", value: "98.1%", note: "Rejected stock quarantined" },
      { label: "Unit Cost Variance", value: "-3.2%", note: "BOM + labor + machine" },
    ],
    workflowTitle: "Shop Floor & Procurement Status",
    rows: [
      { title: "PO-3018 · CNC Housing Batch (250u) · Line B", badge: "In Progress" },
      { title: "QC-912 · 246 Accepted / 4 Rework · Verified", badge: "Released" },
      { title: "SUP-204 · Anodized Alloy Sheet · Arrives Tue", badge: "Ordered" },
    ],
    aiTitle: "Production AI Insight",
    aiFinding:
      "Milling Center #2 utilization is at 96% this week while M6 fasteners have 12% shortage for PO-3022.",
    aiAction: "Flags procurement PO & machine schedule conflict",
  },
};

const features = [
  {
    icon: "overview" as const,
    title: "Industry-Adaptive Workspaces",
    description:
      "Select your industry during onboarding and Orbis automatically provisions tailored modules, workflows, and KPIs without manual setup.",
  },
  {
    icon: "command-center" as const,
    title: "AI Command Center & Insights",
    description:
      "Ask questions across live workspace records, detect operational bottlenecks early, and review actionable recommendations with clear impact.",
  },
  {
    icon: "orders" as const,
    title: "Unified Orders, Inventory & BOM",
    description:
      "Track stock movements, order lifecycles, recipes, and bills of materials from a single transactional ledger with strict stock integrity.",
  },
  {
    icon: "payments" as const,
    title: "Storefront & Razorpay Payments",
    description:
      "Launch a published online storefront with server-validated shipping, Razorpay & Sandbox checkout, webhook sync, and partial refunds.",
  },
  {
    icon: "deliverables" as const,
    title: "Client Portals & Approvals",
    description:
      "Share secure client review links for agency deliverables, capture versioned feedback, and connect revisions directly to team tasks.",
  },
  {
    icon: "team" as const,
    title: "Multi-Workspace & Role Security",
    description:
      "Switch seamlessly between businesses with PostgreSQL Row-Level Security, token-verified team invitations, and Owner/Admin/Member roles.",
  },
];

const industries = [
  {
    name: "Retail",
    summary: "Catalogs, point-of-sale orders, stock adjustments, customer spend history, and AI demand alerts.",
    tags: ["Products", "Inventory", "Orders", "Customers"],
  },
  {
    name: "E-commerce",
    summary: "Published storefront, cart & checkout, Razorpay payments, shipping fulfillment, and restockable returns.",
    tags: ["Storefront", "Fulfillment", "Payments", "Returns"],
  },
  {
    name: "Restaurant & Food",
    summary: "Kitchen ticket queues, visual table layouts & reservations, dine-in/takeaway/delivery, and recipe BOMs.",
    tags: ["Kitchen", "Tables", "Services", "Analytics"],
  },
  {
    name: "Service Businesses",
    summary: "Service catalogs, staff-assigned bookings with database-level double-booking prevention, and client history.",
    tags: ["Services", "Appointments", "Staff", "Retention"],
  },
  {
    name: "Consulting Firms",
    summary: "Client management, engagements, task collaboration, deliverables, and milestone-based invoicing.",
    tags: ["Engagements", "Deliverables", "Milestones", "Invoices"],
  },
  {
    name: "Marketing Agencies",
    summary: "Multi-channel campaigns, versioned creative deliverables, client review portals, and content calendars.",
    tags: ["Campaigns", "Deliverables", "Calendar", "ROAS"],
  },
  {
    name: "Manufacturing",
    summary: "Multi-level BOMs, production orders, quality inspections, supplier procurement, and machine/labor costing.",
    tags: ["BOM", "Production", "Quality Control", "Costing"],
  },
  {
    name: "Multi-Business Teams",
    summary: "Run multiple brands or client workspaces under one login with strict per-business data isolation.",
    tags: ["Workspaces", "RBAC", "Invitations", "Audit-Ready"],
  },
];

function getPreviewContent(
  industry: PreviewKey,
  navItem: string,
): NavViewSpec {
  const base = previewData[industry];
  if (navItem === "Overview" || !navItem) {
    return base;
  }

  if (navItem === "AI Command Center") {
    return {
      kpis: [
        { label: "Live Context Scope", value: base.label, note: `${base.workspace} records` },
        { label: "Open AI Signals", value: "4", note: "2 high-priority actions" },
        { label: "Last Sync", value: "Just now", note: "Real-time workspace data" },
      ],
      workflowTitle: `AI Command Center · ${base.label} Prompts`,
      rows: [
        { title: `"Summarize today's ${base.label.toLowerCase()} bottlenecks & revenue"`, badge: "Prompt" },
        { title: base.aiFinding, badge: "Insight" },
        { title: `Proposed Action: ${base.aiAction}`, badge: "Approve" },
      ],
      aiTitle: "Assistant Response",
      aiFinding: `Analyzed live ${base.workspace} tables. ${base.aiFinding}`,
      aiAction: "Ready to execute or dismiss",
    };
  }

  return {
    kpis: [
      { label: `${navItem} Active`, value: base.kpis[1]?.value ?? "24", note: `${base.workspace}` },
      { label: "Module Status", value: "Synced", note: "RLS & live database" },
      { label: "Performance", value: base.kpis[0]?.value ?? "₹18,400", note: base.kpis[0]?.note ?? "On track" },
    ],
    workflowTitle: `${navItem} · Live Workspace View`,
    rows: base.rows.map((row, index) =>
      index === 0
        ? { title: `${navItem} · ${row.title}`, badge: row.badge }
        : row,
    ),
    aiTitle: `${navItem} AI Signal`,
    aiFinding: base.aiFinding,
    aiAction: base.aiAction,
  };
}

export function LandingPage({ isAuthenticated }: { isAuthenticated: boolean }) {
  const [activePreview, setActivePreview] = useState<PreviewKey>("ecommerce");
  const [activeNav, setActiveNav] = useState<string>("Overview");
  const baseIndustry = previewData[activePreview];
  const resolvedNav = baseIndustry.nav.includes(activeNav)
    ? activeNav
    : "Overview";
  const current = getPreviewContent(activePreview, resolvedNav);

  return (
    <div className="landing-page">
      <header className="landing-header">
        <div className="landing-container landing-header-inner">
          <Link className="brand" href="/">
            <span className="brand-mark" aria-hidden="true">
              ◉
            </span>
            <span>Orbis</span>
          </Link>

          <nav className="landing-nav" aria-label="Landing navigation">
            <a href="#preview">Preview</a>
            <a href="#features">Features</a>
            <a href="#industries">Industries</a>
            <a href="#ai">AI Engine</a>
          </nav>

          <div className="landing-header-actions">
            {isAuthenticated ? (
              <Link className="landing-btn-primary" href="/dashboard">
                Open Dashboard
              </Link>
            ) : (
              <>
                <Link className="landing-btn-ghost" href="/login">
                  Log in
                </Link>
                <Link className="landing-btn-primary" href="/signup">
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className="landing-hero">
          <div className="landing-container">
            <span className="landing-pill">
              <span className="landing-pill-dot" aria-hidden="true" />
              AI-Powered Multi-Industry Business OS
            </span>

            <h1>Run your entire business from one intelligent workspace.</h1>

            <p className="landing-hero-sub">
              Orbis adapts to how your company actually operates—combining
              industry-specific workflows for retail, e-commerce, restaurants,
              services, consulting, agencies, and manufacturing with a real-time
              AI Command Center.
            </p>

            <div className="landing-hero-ctas">
              {isAuthenticated ? (
                <Link
                  className="landing-btn-primary landing-btn-lg"
                  href="/dashboard"
                >
                  Go to Your Workspace →
                </Link>
              ) : (
                <>
                  <Link
                    className="landing-btn-primary landing-btn-lg"
                    href="/signup"
                  >
                    Create Free Workspace →
                  </Link>
                  <Link
                    className="landing-btn-ghost landing-btn-lg"
                    href="/login"
                  >
                    Sign In
                  </Link>
                </>
              )}
              <a className="landing-btn-ghost landing-btn-lg" href="#preview">
                Explore Live Preview
              </a>
            </div>

            <div className="landing-hero-meta">
              <span>✓ 7 Specialized Industry Suites</span>
              <span>✓ Real-Time Supabase &amp; RLS Isolation</span>
              <span>✓ Built-in AI Insights &amp; Command Center</span>
            </div>

            <div className="landing-preview-wrap" id="preview">
              <div className="landing-preview-window">
                <div className="landing-preview-bar">
                  <div className="landing-window-dots" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </div>

                  <div
                    className="landing-preview-tabs"
                    role="tablist"
                    aria-label="Industry workspace preview"
                  >
                    {(Object.keys(previewData) as PreviewKey[]).map((key) => (
                      <button
                        key={key}
                        type="button"
                        role="tab"
                        aria-selected={activePreview === key}
                        className={`landing-preview-tab${activePreview === key ? " is-active" : ""}`}
                        onClick={() => {
                          setActivePreview(key);
                          setActiveNav("Overview");
                        }}
                      >
                        {previewData[key].label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="landing-preview-body">
                  <aside className="landing-preview-sidebar">
                    <div className="landing-preview-ws">
                      ◉ {baseIndustry.workspace}
                    </div>
                    {baseIndustry.nav.map((item) => (
                      <button
                        key={item}
                        type="button"
                        className={`landing-preview-nav-item${resolvedNav === item ? " is-active" : ""}`}
                        onClick={() => setActiveNav(item)}
                      >
                        <span>{item}</span>
                        {item === "AI Command Center" && (
                          <span className="landing-preview-ai-chip">AI</span>
                        )}
                      </button>
                    ))}
                  </aside>

                  <div className="landing-preview-main">
                    <div className="landing-preview-kpis">
                      {current.kpis.map((kpi) => (
                        <div key={kpi.label} className="landing-preview-kpi">
                          <span>{kpi.label}</span>
                          <strong>{kpi.value}</strong>
                          <small>{kpi.note}</small>
                        </div>
                      ))}
                    </div>

                    <div className="landing-preview-split">
                      <div className="landing-preview-card">
                        <h4>{current.workflowTitle}</h4>
                        <div className="landing-preview-list">
                          {current.rows.map((row) => (
                            <div key={row.title} className="landing-preview-row">
                              <span>{row.title}</span>
                              <span className="landing-preview-badge">
                                {row.badge}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="landing-preview-card">
                        <h4>✦ {current.aiTitle}</h4>
                        <p
                          style={{
                            margin: "0 0 12px",
                            fontSize: "13px",
                            lineHeight: 1.6,
                            color: "#d4d4dc",
                          }}
                        >
                          {current.aiFinding}
                        </p>
                        <div className="landing-preview-row">
                          <span style={{ color: "#c4b5fd", fontWeight: 600 }}>
                            {current.aiAction}
                          </span>
                          <span className="landing-preview-badge">AI</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="landing-section" id="features">
          <div className="landing-container">
            <div className="landing-section-head">
              <p className="landing-eyebrow">Platform Capabilities</p>
              <h2>Built for real operations, not generic spreadsheets</h2>
              <p>
                Every module shares one transactional foundation—customers,
                inventory, orders, team permissions, and AI—while adapting to
                your exact business model.
              </p>
            </div>

            <div className="landing-grid-3">
              {features.map((feature) => (
                <article key={feature.title} className="landing-card">
                  <div className="landing-card-icon">
                    <DashboardIcon name={feature.icon} />
                  </div>
                  <h3>{feature.title}</h3>
                  <p>{feature.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="landing-section" id="industries">
          <div className="landing-container">
            <div className="landing-section-head">
              <p className="landing-eyebrow">Supported Industries</p>
              <h2>Software tailored to how each industry works</h2>
              <p>
                Pick your industry during onboarding and unlock dedicated tools
                immediately—no complex plugin hunting required.
              </p>
            </div>

            <div className="landing-grid-4">
              {industries.map((industry) => (
                <article key={industry.name} className="landing-card">
                  <h3>{industry.name}</h3>
                  <p>{industry.summary}</p>
                  <div className="landing-industry-tags">
                    {industry.tags.map((tag) => (
                      <span key={tag} className="landing-industry-tag">
                        {tag}
                      </span>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="landing-section" id="ai">
          <div className="landing-container">
            <div className="landing-ai-box">
              <div>
                <p className="landing-eyebrow">Orbis AI Engine</p>
                <h2
                  style={{
                    margin: 0,
                    fontSize: "clamp(26px, 3.5vw, 36px)",
                    letterSpacing: "-0.03em",
                    color: "#ffffff",
                  }}
                >
                  Turn live operational data into clear next actions
                </h2>
                <p
                  style={{
                    margin: "14px 0 0",
                    color: "#a1a1aa",
                    fontSize: "15.5px",
                    lineHeight: 1.65,
                  }}
                >
                  Orbis analyzes real records inside your workspace—never
                  generic templates—to surface risks, margin leaks, delays, and
                  growth opportunities specific to your industry.
                </p>

                <div className="landing-ai-points">
                  <div className="landing-ai-point">
                    <span className="landing-ai-check">✦</span>
                    <span>
                      <strong>Industry-Specific Diagnostics:</strong> Detects
                      raw-material shortages in manufacturing, double-bookings or
                      churn in services, over-budget campaigns in agencies, and
                      kitchen delays in restaurants.
                    </span>
                  </div>
                  <div className="landing-ai-point">
                    <span className="landing-ai-check">✦</span>
                    <span>
                      <strong>AI Command Center:</strong> Chat directly with
                      your live business context to summarize revenue, pending
                      orders, overdue invoices, and team workload.
                    </span>
                  </div>
                  <div className="landing-ai-point">
                    <span className="landing-ai-check">✦</span>
                    <span>
                      <strong>Human-in-the-Loop Actions:</strong> Review,
                      approve, or dismiss AI-proposed operational actions with
                      full audit history.
                    </span>
                  </div>
                </div>
              </div>

              <div className="landing-preview-card" style={{ alignSelf: "center" }}>
                <h4>Live AI Report · Prioritized Signals</h4>
                <div className="landing-preview-list">
                  <div className="landing-preview-row">
                    <span>High-Priority · Stockout Risk on 3 Top SKUs</span>
                    <span className="landing-preview-badge">Action Ready</span>
                  </div>
                  <div className="landing-preview-row">
                    <span>Margin Alert · Food Cost +4.1% This Week</span>
                    <span className="landing-preview-badge">Review</span>
                  </div>
                  <div className="landing-preview-row">
                    <span>Agency Pacing · 2 Campaign Tasks Overdue</span>
                    <span className="landing-preview-badge">Flagged</span>
                  </div>
                  <div className="landing-preview-row">
                    <span>Consulting · ₹6,400 Overdue Invoice Balance</span>
                    <span className="landing-preview-badge">Follow Up</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="landing-section">
          <div className="landing-container">
            <div className="landing-cta-banner">
              <h2>Ready to unify your business operations?</h2>
              <p>
                Create your Orbis workspace in seconds, invite your team, and
                start running your industry workflows on one modern platform.
              </p>
              <div className="landing-hero-ctas">
                {isAuthenticated ? (
                  <Link
                    className="landing-btn-primary landing-btn-lg"
                    href="/dashboard"
                  >
                    Open Dashboard →
                  </Link>
                ) : (
                  <>
                    <Link
                      className="landing-btn-primary landing-btn-lg"
                      href="/signup"
                    >
                      Get Started Free →
                    </Link>
                    <Link
                      className="landing-btn-ghost landing-btn-lg"
                      href="/login"
                    >
                      Log in to Existing Workspace
                    </Link>
                  </>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-container landing-footer-inner">
          <div>
            <strong>Orbis</strong> · AI-Powered Multi-Industry Business Platform
          </div>
          <div className="landing-footer-links">
            <a href="#features">Features</a>
            <a href="#industries">Industries</a>
            <a href="#ai">AI Engine</a>
            <Link href="/login">Log in</Link>
            <Link href="/signup">Sign up</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
