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

const PRIORITY_MODULE_KEYS = new Set([
  "storefront",
  "kitchen",
  "tables",
  "restaurant-services",
  "services",
  "appointments",
  "engagements",
  "tasks",
  "invoices",
  "campaigns",
  "deliverables",
  "content-calendar",
  "bom",
  "production",
  "quality-control",
  "procurement",
  "products",
  "inventory",
  "orders",
  "payments",
  "returns",
  "customers",
]);

export function buildWorkspaceTourSteps(params: {
  businessName: string;
  modules: readonly DisplayModuleDefinition[];
  canManageModules: boolean;
}): TourStep[] {
  const { businessName, modules, canManageModules } = params;
  const steps: TourStep[] = [
    {
      id: "welcome",
      badge: "Workspace Ready",
      title: `Welcome to ${businessName}`,
      description:
        "Your workspace is set up with tools tailored to your industry. Take a quick guided tour to see where everything lives, or skip anytime.",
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

  const overviewMod = modules.find((m) => m.key === "overview");
  if (overviewMod) {
    steps.push({
      id: "nav-overview",
      badge: "Dashboard",
      title: "Business Overview",
      description:
        "Track your live KPIs, revenue trends, and recent operational activity from your main dashboard.",
      targetSelector: '[data-tour="nav-overview"]',
      requiresSidebar: true,
    });
  }

  const industryModules = modules
    .filter(
      (m) =>
        m.key !== "overview" &&
        m.key !== "insights" &&
        m.key !== "command-center" &&
        PRIORITY_MODULE_KEYS.has(m.key),
    )
    .slice(0, 5);

  for (const mod of industryModules) {
    steps.push({
      id: `nav-${mod.key}`,
      badge: "Industry Workflow",
      title: mod.name,
      description: mod.description,
      targetSelector: `[data-tour="nav-${mod.key}"]`,
      requiresSidebar: true,
    });
  }

  const commandCenterMod = modules.find((m) => m.key === "command-center");
  if (commandCenterMod) {
    steps.push({
      id: "nav-command-center",
      badge: "Orbis AI",
      title: "AI Command Center",
      description:
        "Ask questions in plain language about your live revenue, pending work, stock levels, and operational priorities.",
      targetSelector: '[data-tour="nav-command-center"]',
      requiresSidebar: true,
    });
  } else {
    const insightsMod = modules.find((m) => m.key === "insights");
    if (insightsMod) {
      steps.push({
        id: "nav-insights",
        badge: "Orbis AI",
        title: "AI Insights & Actions",
        description: insightsMod.description,
        targetSelector: '[data-tour="nav-insights"]',
        requiresSidebar: true,
      });
    }
  }

  steps.push({
    id: "nav-team",
    badge: "Collaboration",
    title: "Team & Permissions",
    description: canManageModules
      ? "Invite team members by email, assign Admin or Member roles, and manage who has access to this workspace."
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
