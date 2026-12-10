import type { ReactNode } from "react";

export type DashboardIconName =
  | "overview"
  | "customers"
  | "products"
  | "inventory"
  | "orders"
  | "insights"
  | "command-center"
  | "services"
  | "appointments"
  | "engagements"
  | "tasks"
  | "time-tracking"
  | "invoices"
  | "campaigns"
  | "campaign-tasks"
  | "deliverables"
  | "content-calendar"
  | "campaign-analytics"
  | "bom"
  | "production"
  | "quality-control"
  | "procurement"
  | "production-costing"
  | "workforce-machines"
  | "restaurant-analytics"
  | "kitchen"
  | "tables"
  | "restaurant-services"
  | "fulfillment"
  | "returns"
  | "ecommerce-analytics"
  | "storefront"
  | "payments"
  | "team"
  | "settings";

const iconContent: Record<DashboardIconName, ReactNode> = {
  overview: (
    <>
      <rect x="3" y="3" width="8" height="8" rx="1.5" />
      <rect x="13" y="3" width="8" height="5" rx="1.5" />
      <rect x="13" y="10" width="8" height="11" rx="1.5" />
      <rect x="3" y="13" width="8" height="8" rx="1.5" />
    </>
  ),
  customers: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.5-3.5 2.8-5.5 6.5-5.5s6 2 6.5 5.5" />
      <path d="M16 5a3.5 3.5 0 0 1 0 6.8M17 14.5c2.4.7 3.8 2.5 4.2 5.5" />
    </>
  ),
  products: (
    <>
      <path d="m12 3 8.5 4.5v9L12 21l-8.5-4.5v-9L12 3Z" />
      <path d="m3.8 7.7 8.2 4.5 8.2-4.5M12 12.2V21M7.5 5.4l8.4 4.8" />
    </>
  ),
  inventory: (
    <>
      <path d="M4 7.5 12 3l8 4.5v9L12 21l-8-4.5v-9Z" />
      <path d="m4.3 7.7 7.7 4.4 7.7-4.4M12 12v9M8 5.2l8 4.6" />
    </>
  ),
  orders: (
    <>
      <path d="M6 3.5h12v17l-3-1.8-3 1.8-3-1.8-3 1.8v-17Z" />
      <path d="M9 8h6M9 12h6M9 16h3" />
    </>
  ),
  insights: (
    <>
      <path d="M4 19.5h16M6.5 16V11M12 16V6M17.5 16v-3" />
      <path d="m5 8 5-3 5 4 4-4" />
    </>
  ),
  "command-center": (
    <>
      <path d="m12 2 1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8L12 2Z" />
      <path d="m19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15ZM5 14l1.1 2.9L9 18l-2.9 1.1L5 22l-1.1-2.9L1 18l2.9-1.1L5 14Z" />
    </>
  ),
  "quality-control": (
    <>
      <path d="M9 12l2 2 4-4" />
      <path d="M12 3l7 4v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V7l7-4z" />
    </>
  ),
  procurement: (
    <>
      <path d="M6 2h12v20l-3-2-3 2-3-2-3 2V2z" />
      <path d="M9 7h6" />
      <path d="M9 11h6" />
      <path d="M9 15h4" />
    </>
  ),
  "production-costing": (
    <>
      <path d="M12 2v20" />
      <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
    </>
  ),
  "workforce-machines": (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </>
  ),
  "restaurant-analytics": (
    <>
      <path d="M3 3v18h18" />
      <path d="M7 16v-4" />
      <path d="M12 16V8" />
      <path d="M17 16v-7" />
    </>
  ),
  kitchen: (
    <>
      <path d="M12 12c2-2.96 0-7-1-8 0 3.038-1.773 4.741-3 6-1.226 1.26-2 3.24-2 5a6 6 0 1 0 12 0c0-1.532-1.056-3.94-2-5-1.786 3-2.791 3-4 2z" />
    </>
  ),
  tables: (
    <>
      <rect x="3" y="8" width="18" height="4" rx="1" />
      <path d="M6 12v8" />
      <path d="M18 12v8" />
      <path d="M7 4h10" />
    </>
  ),
  "restaurant-services": (
    <>
      <path d="M3 12h18" />
      <path d="M5 12a7 7 0 0 1 14 0" />
      <path d="M12 5V3" />
      <path d="M3 16h18" />
    </>
  ),
  fulfillment: (
    <>
      <rect x="1" y="3" width="15" height="13" rx="1" />
      <path d="M16 8h4l3 3v5h-7V8z" />
      <circle cx="5.5" cy="18.5" r="2.5" />
      <circle cx="18.5" cy="18.5" r="2.5" />
    </>
  ),
  returns: (
    <>
      <path d="M3 7v6h6" />
      <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
    </>
  ),
  "ecommerce-analytics": (
    <>
      <path d="M3 3v18h18" />
      <path d="M7 15l4-4 3 3 5-6" />
    </>
  ),
  storefront: (
    <>
      <path d="M3 9l1-5h16l1 5" />
      <path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0" />
      <path d="M5 12v8h14v-8" />
    </>
  ),
  payments: (
    <>
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <path d="M2 10h20" />
    </>
  ),
  settings: (
    <>
      <path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z" />
      <path d="m19.4 15 .1.1a1.8 1.8 0 1 1-2.5 2.5l-.1-.1a1.8 1.8 0 0 0-3 .9v.2a1.8 1.8 0 1 1-3.6 0v-.2a1.8 1.8 0 0 0-3-.9l-.1.1a1.8 1.8 0 1 1-2.5-2.5l.1-.1a1.8 1.8 0 0 0-.9-3h-.2a1.8 1.8 0 1 1 0-3.6h.2a1.8 1.8 0 0 0 .9-3l-.1-.1a1.8 1.8 0 1 1 2.5-2.5l.1.1a1.8 1.8 0 0 0 3-.9v-.2a1.8 1.8 0 1 1 3.6 0v.2a1.8 1.8 0 0 0 3 .9l.1-.1a1.8 1.8 0 1 1 2.5 2.5l-.1.1a1.8 1.8 0 0 0 .9 3h.2a1.8 1.8 0 1 1 0 3.6h-.2a1.8 1.8 0 0 0-.9 3Z" />
    </>
  ),
  team: (
    <>
      <circle cx="9" cy="8.5" r="3" />
      <path d="M3 19.5c.6-3.2 2.8-5 6-5s5.4 1.8 6 5" />
      <circle cx="17" cy="9.5" r="2.5" />
      <path d="M16.5 14.8c2.3.5 3.9 2 4.5 4.7" />
    </>
  ),
  services: (
    <>
      <rect x="3.5" y="6.5" width="17" height="13" rx="2" />
      <path d="M8.5 6.5V5a1.5 1.5 0 0 1 1.5-1.5h4A1.5 1.5 0 0 1 15.5 5v1.5M3.5 11.5h17" />
    </>
  ),
  appointments: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
      <path d="M8 3.5v3M16 3.5v3M3.5 9.5h17M8.5 14l2 2 4.5-4.5" />
    </>
  ),
  engagements: (
    <>
      <path d="M4 6.5h16v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-12Z" />
      <path d="M9 6.5V5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5v1.5M8 12h8M8 16h5" />
    </>
  ),
  tasks: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="m8 10 1.5 1.5L12.5 8.5M14.5 10H17M8 15l1.5 1.5 3-3M14.5 15H17" />
    </>
  ),
  "time-tracking": (
    <>
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2.5 2.5M9.5 3h5M12 3v2" />
    </>
  ),
  invoices: (
    <>
      <path d="M6 3.5h12v17l-3-1.8-3 1.8-3-1.8-3 1.8v-17Z" />
      <path d="M9 8.5h6M9 12.5h4M12 15.5v1.5" />
    </>
  ),
  campaigns: (
    <>
      <path d="M4 13V8a1 1 0 0 1 1-1h4l8-3v14l-8-3H5a1 1 0 0 1-1-1v-2Z" />
      <path d="M8 15v4.5M19 9.5a3 3 0 0 1 0 4" />
    </>
  ),
  "campaign-tasks": (
    <>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="m8 10 1.5 1.5L12.5 8.5M14.5 10H17M8 15l1.5 1.5 3-3M14.5 15H17" />
    </>
  ),
  deliverables: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <circle cx="8.5" cy="9.5" r="1.5" />
      <path d="m4.5 17 4.5-4.5 3.5 3.5 2.5-2.5 4.5 3.5" />
    </>
  ),
  "content-calendar": (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
      <path d="M8 3.5v3M16 3.5v3M3.5 9.5h17M8 13.5h3M13 13.5h3M8 17h3" />
    </>
  ),
  "campaign-analytics": (
    <>
      <path d="M4 19.5h16M7 16v-5M12 16V8M17 16v-8" />
    </>
  ),
  bom: (
    <>
      <path d="M5 4.5h14v15H5z" />
      <path d="M8.5 9h7M8.5 12.5h7M8.5 16h4" />
    </>
  ),
  production: (
    <>
      <path d="M3 20V10l5 3V10l5 3V7h8v13H3Z" />
      <path d="M16 12h2M16 15.5h2" />
    </>
  ),
};

export function DashboardIcon({
  name,
  className,
}: {
  name: DashboardIconName;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.6"
      viewBox="0 0 24 24"
    >
      {iconContent[name]}
    </svg>
  );
}
