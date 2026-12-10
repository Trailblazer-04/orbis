import type { DisplayModuleDefinition } from "@/lib/modules/registry";

export type TourStep = {
  id: string;
  title: string;
  description: string;
  targetSelector: string | null;
  requiresSidebar?: boolean;
  badge?: string;
};

const TOUR_PENDING_PREFIX = "orbis-tour-pending:";
const TOUR_DONE_PREFIX = "orbis-tour-done:";

export function markWorkspaceTourPending(businessId: string) {
  if (typeof window === "undefined" || !businessId) return;
  try {
    window.localStorage.removeItem(`${TOUR_DONE_PREFIX}${businessId}`);
    window.localStorage.setItem(`${TOUR_PENDING_PREFIX}${businessId}`, "1");
  } catch {
    // Ignore storage errors in restricted browsing modes
  }
}

export function isWorkspaceTourPending(businessId: string): boolean {
  if (typeof window === "undefined" || !businessId) return false;
  try {
    const pending = window.localStorage.getItem(
      `${TOUR_PENDING_PREFIX}${businessId}`,
    );
    const done = window.localStorage.getItem(`${TOUR_DONE_PREFIX}${businessId}`);
    return pending === "1" && done !== "1";
  } catch {
    return false;
  }
}

export function completeWorkspaceTour(businessId: string) {
  if (typeof window === "undefined" || !businessId) return;
  try {
    window.localStorage.removeItem(`${TOUR_PENDING_PREFIX}${businessId}`);
    window.localStorage.setItem(`${TOUR_DONE_PREFIX}${businessId}`, "1");
  } catch {
    // Ignore storage errors
  }
}

export function replayWorkspaceTour(businessId: string) {
  markWorkspaceTourPending(businessId);
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("orbis:start-workspace-tour", {
        detail: { businessId },
      }),
    );
  }
}

type IndustryTourProfile = {
  welcomeBadge: string;
  welcomeSummary: string;
  overviewDescription: string;
  moduleOrder: readonly string[];
};

const INDUSTRY_PROFILES: Record<string, IndustryTourProfile> = {
  retail: {
    welcomeBadge: "Retail Workspace Ready",
    welcomeSummary:
      "Your retail workspace is configured with customer tracking, product catalog, inventory stock control, orders, and AI insights.",
    overviewDescription:
      "Monitor store revenue, order volume, low-stock alerts, and recent customer activity at a glance.",
    moduleOrder: ["customers", "products", "inventory", "orders"],
  },
  ecommerce: {
    welcomeBadge: "E-Commerce Workspace Ready",
    welcomeSummary:
      "Your online store workspace connects your public storefront, Razorpay & Sandbox payments, shipping fulfillment, returns, and analytics.",
    overviewDescription:
      "Track storefront sales, revenue trends, stock alerts, and order fulfillment from one unified dashboard.",
    moduleOrder: [
      "storefront",
      "products",
      "inventory",
      "orders",
      "fulfillment",
      "payments",
      "returns",
      "ecommerce-analytics",
    ],
  },
  restaurant: {
    welcomeBadge: "Restaurant & Kitchen Ready",
    welcomeSummary:
      "Your restaurant workspace separates Menu Items from Kitchen Stock and connects Recipes & Costing, Orders & Kitchen, Tables, Service Channels, and Suppliers.",
    overviewDescription:
      "Monitor restaurant sales, kitchen stock shortages, recent orders, and dining operations at a glance.",
    moduleOrder: [
      "products",
      "bom",
      "inventory",
      "orders",
      "tables",
      "restaurant-services",
      "procurement",
      "restaurant-analytics",
      "customers",
    ],
  },
  services: {
    welcomeBadge: "Service Business Ready",
    welcomeSummary:
      "Your service workspace is tailored for client management, service offerings, and conflict-free appointment scheduling.",
    overviewDescription:
      "Track upcoming appointments, completion rates, service revenue trends, and active offerings.",
    moduleOrder: ["customers", "services", "appointments"],
  },
  consulting: {
    welcomeBadge: "Consulting Workspace Ready",
    welcomeSummary:
      "Your consulting workspace focuses on client accounts, engagements, deliverables & tasks, and multi-invoice billing.",
    overviewDescription:
      "Monitor active engagements, upcoming deadlines, milestone progress, and collected vs. outstanding invoice balances.",
    moduleOrder: ["customers", "engagements", "tasks", "invoices"],
  },
  marketing_agency: {
    welcomeBadge: "Agency Workspace Ready",
    welcomeSummary:
      "Your marketing & creative agency workspace connects client accounts, campaigns, tasks, versioned deliverable approvals, content calendar, and channel ROAS.",
    overviewDescription:
      "Track active retainers, ongoing campaigns, budget pacing, and upcoming creative deadlines.",
    moduleOrder: [
      "customers",
      "campaigns",
      "campaign-tasks",
      "deliverables",
      "content-calendar",
      "campaign-analytics",
    ],
  },
  manufacturing: {
    welcomeBadge: "Manufacturing Workspace Ready",
    welcomeSummary:
      "Your production workspace connects Bills of Materials, Production Orders, Quality Control, Suppliers & Procurement, Costing, and Workforce & Machines.",
    overviewDescription:
      "Monitor active production runs, raw material shortages, finished goods stock, and workshop throughput.",
    moduleOrder: [
      "products",
      "bom",
      "inventory",
      "production",
      "quality-control",
      "procurement",
      "production-costing",
      "workforce-machines",
    ],
  },
  other: {
    welcomeBadge: "Workspace Ready",
    welcomeSummary:
      "Your Orbis workspace is ready with core customer, catalog, stock, order, and AI intelligence tools.",
    overviewDescription:
      "Track live KPIs, revenue trends, stock alerts, and recent operational activity from your main dashboard.",
    moduleOrder: ["customers", "products", "inventory", "orders"],
  },
};

export function buildWorkspaceTourSteps(params: {
  businessName: string;
  industryKey: string;
  modules: readonly DisplayModuleDefinition[];
  canManageModules: boolean;
}): TourStep[] {
  const { businessName, industryKey, modules, canManageModules } = params;
  const profile = INDUSTRY_PROFILES[industryKey] ?? INDUSTRY_PROFILES.other;
  const moduleByKey = new Map<string, DisplayModuleDefinition>(
    modules.map((m) => [m.key, m]),
  );

  const steps: TourStep[] = [
    {
      id: "welcome",
      badge: profile.welcomeBadge,
      title: `Welcome to ${businessName}`,
      description: `${profile.welcomeSummary} Take a quick guided tour or skip anytime.`,
      targetSelector: null,
    },
    {
      id: "workspace-switcher",
      badge: "Workspaces",
      title: "Switch or create workspaces",
      description:
        "Switch between businesses you own or belong to, see your role at a glance, or create and join additional workspaces.",
      targetSelector: '[data-tour="workspace-switcher"]',
      requiresSidebar: true,
    },
  ];

  const overviewMod = moduleByKey.get("overview");
  if (overviewMod) {
    steps.push({
      id: "nav-overview",
      badge: "Dashboard",
      title: "Business Overview",
      description: profile.overviewDescription,
      targetSelector: '[data-tour="nav-overview"]',
      requiresSidebar: true,
    });
  }

  // Add industry-ordered modules that are actually enabled in this workspace
  const addedKeys = new Set<string>(["overview", "insights", "command-center"]);
  for (const key of profile.moduleOrder) {
    const mod = moduleByKey.get(key);
    if (!mod || addedKeys.has(mod.key)) continue;
    addedKeys.add(mod.key);
    steps.push({
      id: `nav-${mod.key}`,
      badge: "Workflow",
      title: mod.name,
      description: mod.description,
      targetSelector: `[data-tour="nav-${mod.key}"]`,
      requiresSidebar: true,
    });
  }

  // Include any additional enabled modules (e.g. if an admin manually enabled one)
  for (const mod of modules) {
    if (addedKeys.has(mod.key)) continue;
    addedKeys.add(mod.key);
    steps.push({
      id: `nav-${mod.key}`,
      badge: "Module",
      title: mod.name,
      description: mod.description,
      targetSelector: `[data-tour="nav-${mod.key}"]`,
      requiresSidebar: true,
    });
  }

  const insightsMod = moduleByKey.get("insights");
  if (insightsMod) {
    steps.push({
      id: "nav-insights",
      badge: "Orbis AI",
      title: insightsMod.name,
      description:
        "Review AI-generated diagnostics tailored to your industry data, with clear impact explanations and actionable next steps.",
      targetSelector: '[data-tour="nav-insights"]',
      requiresSidebar: true,
    });
  }

  const commandCenterMod = moduleByKey.get("command-center");
  if (commandCenterMod) {
    steps.push({
      id: "nav-command-center",
      badge: "Orbis AI",
      title: commandCenterMod.name,
      description:
        "Ask questions in plain language about your live workspace records, bottlenecks, revenue, and priorities.",
      targetSelector: '[data-tour="nav-command-center"]',
      requiresSidebar: true,
    });
  }

  steps.push({
    id: "nav-team",
    badge: "Collaboration",
    title: "Team & Permissions",
    description: canManageModules
      ? "Invite team members by email, assign Admin or Member roles, and manage workspace access."
      : "View your workspace team members and their roles.",
    targetSelector: '[data-tour="nav-team"]',
    requiresSidebar: true,
  });

  steps.push({
    id: "nav-settings",
    badge: "Settings & Help",
    title: "Business Settings",
    description:
      "Update workspace details, review enabled modules, or replay this guided tour anytime from Business Settings.",
    targetSelector: '[data-tour="nav-settings"]',
    requiresSidebar: true,
  });

  steps.push({
    id: "complete",
    badge: "All Set",
    title: `You're ready to run ${businessName}`,
    description:
      "Your workspace is ready for live data. You can always replay this tour later from Settings.",
    targetSelector: null,
  });

  return steps;
}
