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
    key: "time-tracking",
    name: "Time Tracking",
    description: "Track billable hours on engagements and tasks with timers or manual logs.",
    icon: "time-tracking",
    route: "/dashboard/time-tracking",
    availabilityRequirements: ["engagements"],
    core: false,
  },
  {
    key: "invoices",
    name: "Invoices",
    description: "Issue multiple invoices per engagement, track due dates, and record payments.",
    icon: "invoices",
    route: "/dashboard/invoices",
    availabilityRequirements: ["engagements"],
    core: false,
  },
  {
    key: "campaigns",
    name: "Campaigns",
    description: "Plan client marketing campaigns, channels, budgets, and deadlines.",
    icon: "campaigns",
    route: "/dashboard/campaigns",
    availabilityRequirements: ["customers"],
    core: false,
  },
  {
    key: "campaign-tasks",
    name: "Campaign Tasks",
    description: "Assign creative and marketing tasks to team members and track progress.",
    icon: "campaign-tasks",
    route: "/dashboard/campaign-tasks",
    availabilityRequirements: ["campaigns"],
    core: false,
  },
  {
    key: "deliverables",
    name: "Deliverables",
    description: "Manage creative assets, revision history, and client approvals.",
    icon: "deliverables",
    route: "/dashboard/deliverables",
    availabilityRequirements: ["customers", "campaigns"],
    core: false,
  },
  {
    key: "content-calendar",
    name: "Content Calendar",
    description: "Plan and schedule client content posts across marketing channels.",
    icon: "content-calendar",
    route: "/dashboard/content-calendar",
    availabilityRequirements: ["customers", "campaigns"],
    core: false,
  },
  {
    key: "campaign-analytics",
    name: "Campaign Analytics",
    description: "Track channel impressions, reach, clicks, conversions, spend, and ROAS.",
    icon: "campaign-analytics",
    route: "/dashboard/campaign-analytics",
    availabilityRequirements: ["campaigns"],
    core: false,
  },
  {
    key: "bom",
    name: "Bill of Materials",
    description: "Define the raw materials and quantities required to build each product.",
    icon: "bom",
    route: "/dashboard/bom",
    availabilityRequirements: ["products", "inventory"],
    core: false,
  },
  {
    key: "production",
    name: "Production Orders",
    description: "Schedule production runs, consume raw materials, and track finished goods.",
    icon: "production",
    route: "/dashboard/production",
    availabilityRequirements: ["products", "inventory", "bom"],
    core: false,
  },
  {
    key: "quality-control",
    name: "Quality Control",
    description: "Inspect completed production runs, track defects, and release approved stock.",
    icon: "quality-control",
    route: "/dashboard/quality-control",
    availabilityRequirements: ["products", "inventory", "production"],
    core: false,
  },
  {
    key: "procurement",
    name: "Suppliers & Procurement",
    description: "Manage suppliers, raw material purchase orders, and incoming stock receipts.",
    icon: "procurement",
    route: "/dashboard/procurement",
    availabilityRequirements: ["products", "inventory"],
    core: false,
  },
  {
    key: "production-costing",
    name: "Production Costing",
    description: "Analyze material, labor, and overhead costs, unit margins, and cost trends.",
    icon: "production-costing",
    route: "/dashboard/production-costing",
    availabilityRequirements: ["products", "inventory", "production"],
    core: false,
  },
  {
    key: "workforce-machines",
    name: "Workforce & Machines",
    description: "Manage operators, machine availability, scheduling conflicts, and bottlenecks.",
    icon: "workforce-machines",
    route: "/dashboard/workforce-machines",
    availabilityRequirements: ["products", "production"],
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
    key: "kitchen",
    name: "Kitchen & Orders",
    description: "Manage kitchen order queues, prep status, priorities, and delays.",
    icon: "kitchen",
    route: "/dashboard/kitchen",
    availabilityRequirements: ["orders", "products"],
    core: false,
  },
  {
    key: "tables",
    name: "Tables & Reservations",
    description: "Manage dining floor layout, table availability, walk-ins, and reservations.",
    icon: "tables",
    route: "/dashboard/tables",
    availabilityRequirements: ["orders", "customers"],
    core: false,
  },
  {
    key: "restaurant-services",
    name: "Service Channels",
    description: "Configure dine-in, takeaway, and delivery services and track channel orders.",
    icon: "restaurant-services",
    route: "/dashboard/restaurant-services",
    availabilityRequirements: ["orders", "products"],
    core: false,
  },
  {
    key: "fulfillment",
    name: "Shipping & Fulfillment",
    description: "Pack online orders, assign carriers, track deliveries, and sync order status.",
    icon: "fulfillment",
    route: "/dashboard/fulfillment",
    availabilityRequirements: ["orders", "products"],
    core: false,
  },
  {
    key: "returns",
    name: "Returns & Refunds",
    description: "Manage return requests, issue refunds, and restock returned inventory.",
    icon: "returns",
    route: "/dashboard/returns",
    availabilityRequirements: ["orders", "products", "inventory"],
    core: false,
  },
  {
    key: "ecommerce-analytics",
    name: "Store Analytics",
    description: "Monitor net sales, conversion, fulfillment speed, return rates, and LTV.",
    icon: "ecommerce-analytics",
    route: "/dashboard/ecommerce-analytics",
    availabilityRequirements: ["orders", "products", "inventory"],
    core: false,
  },
  {
    key: "storefront",
    name: "Online Storefront",
    description: "Manage your public store, product listings, shipping options, and checkout.",
    icon: "storefront",
    route: "/dashboard/storefront",
    availabilityRequirements: ["orders", "products", "inventory"],
    core: false,
  },
  {
    key: "payments",
    name: "Payments & Gateway",
    description: "Configure Razorpay or Sandbox checkout, verify transactions, and process refunds.",
    icon: "payments",
    route: "/dashboard/payments",
    availabilityRequirements: ["orders", "customers"],
    core: false,
  },
  {
    key: "restaurant-analytics",
    name: "Restaurant Analytics",
    description: "Track revenue, menu performance, food costs, wastage, and customer trends.",
    icon: "restaurant-analytics",
    route: "/dashboard/restaurant-analytics",
    availabilityRequirements: ["orders", "products", "inventory"],
    core: false,
  },
  {
    key: "insights",
    name: "Insights & Actions",
    description: "Review business trends and approve suggested actions.",
    icon: "insights",
    route: "/dashboard/insights",
    availabilityRequirements: [],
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
    const hasAgency = enabledModuleKeys.has("campaigns");
    return hasRetail || hasServices || hasConsulting || hasAgency;
  }

  return true;
}
