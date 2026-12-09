import type { DashboardIconName } from "@/components/dashboard/dashboard-icon";

export const moduleRegistry = [
  {
    key: "overview",
    name: "Overview",
    description: "A live summary of this business's activity and performance.",
    icon: "overview",
    route: "/dashboard",
    availabilityRequirements: [],
    core: true,
  },
  {
    key: "customers",
    name: "Customers",
    description: "Manage customer details and business relationships.",
    icon: "customers",
    route: "/dashboard/customers",
    availabilityRequirements: [],
    core: false,
  },
  {
    key: "services",
    name: "Services",
    description: "Define the services you offer, pricing, and duration.",
    icon: "services",
    route: "/dashboard/services",
    availabilityRequirements: [],
    core: false,
  },
  {
    key: "appointments",
    name: "Appointments",
    description: "Schedule bookings, assign team members, and track completion.",
    icon: "appointments",
    route: "/dashboard/appointments",
    availabilityRequirements: ["customers", "services"],
    core: false,
  },
  {
    key: "engagements",
    name: "Engagements",
    description: "Manage client projects, deadlines, objectives, and billing.",
    icon: "engagements",
    route: "/dashboard/engagements",
    availabilityRequirements: ["customers"],
    core: false,
  },
  {
    key: "tasks",
    name: "Deliverables & Tasks",
    description: "Break engagements into tasks, assign consultants, and track progress.",
    icon: "tasks",
    route: "/dashboard/tasks",
    availabilityRequirements: ["engagements"],
    core: false,
  },
  {
    key: "products",
    name: "Products",
    description: "Maintain the product and service catalog.",
    icon: "products",
    route: "/dashboard/products",
    availabilityRequirements: [],
    core: false,
  },
  {
    key: "inventory",
    name: "Inventory",
    description: "Track stock levels, alerts, and stock movements.",
    icon: "inventory",
    route: "/dashboard/inventory",
    availabilityRequirements: ["products"],
    core: false,
  },
  {
    key: "orders",
    name: "Orders",
    description: "Create and manage customer orders and payments.",
    icon: "orders",
    route: "/dashboard/orders",
    availabilityRequirements: ["customers", "products"],
    core: false,
  },
  {
    key: "insights",
    name: "Insights & Actions",
    description: "Review business trends and approve suggested actions.",
    icon: "insights",
    route: "/dashboard/insights",
    availabilityRequirements: ["customers"],
    core: false,
  },
  {
    key: "command-center",
    name: "AI Command Center",
    description: "Ask questions about data from enabled business modules.",
    icon: "command-center",
    route: "/dashboard/command-center",
    availabilityRequirements: [],
    core: false,
  },
] as const satisfies readonly {
  key: string;
  name: string;
  description: string;
  icon: DashboardIconName;
  route: string;
  availabilityRequirements: readonly string[];
  core: boolean;
}[];

export type ModuleDefinition = (typeof moduleRegistry)[number];
export type ModuleKey = ModuleDefinition["key"];

export function getModuleDefinition(
  moduleKey: string,
): ModuleDefinition | undefined {
  return moduleRegistry.find((module) => module.key === moduleKey);
}

export function isModuleAvailable(
  module: ModuleDefinition,
  enabledModuleKeys: ReadonlySet<string>,
) {
  if (
    !enabledModuleKeys.has(module.key) ||
    !module.availabilityRequirements.every((requiredModule) =>
      enabledModuleKeys.has(requiredModule),
    )
  ) {
    return false;
  }

  if (module.key === "insights") {
    const hasRetail =
      enabledModuleKeys.has("products") &&
      enabledModuleKeys.has("inventory") &&
      enabledModuleKeys.has("orders");
    const hasServices =
      enabledModuleKeys.has("services") &&
      enabledModuleKeys.has("appointments");
    const hasConsulting = enabledModuleKeys.has("engagements");
    return hasRetail || hasServices || hasConsulting;
  }

  return true;
}
