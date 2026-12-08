import { notFound } from "next/navigation";
import {
  DashboardIcon,
  type DashboardIconName,
} from "@/components/dashboard/dashboard-icon";

const sections: Record<
  string,
  { title: string; description: string; icon: DashboardIconName }
> = {
  customers: {
    title: "Customers",
    description: "Build stronger relationships and keep customer details close.",
    icon: "customers",
  },
  products: {
    title: "Products",
    description: "Keep your products and services organized in one place.",
    icon: "products",
  },
  inventory: {
    title: "Inventory",
    description: "Stay on top of stock levels as your business grows.",
    icon: "inventory",
  },
  orders: {
    title: "Orders",
    description: "Follow orders from checkout through fulfillment.",
    icon: "orders",
  },
  "command-center": {
    title: "AI Command Center",
    description: "Get ready to ask questions and take action with AI.",
    icon: "command-center",
  },
  settings: {
    title: "Settings",
    description: "Manage your workspace preferences.",
    icon: "settings",
  },
};

export default async function DashboardSectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  const details = Object.entries(sections).find(([key]) => key === section)?.[1];

  if (!details) {
    notFound();
  }

  return (
    <section className="dashboard-section-page">
      <div className="section-page-icon">
        <DashboardIcon name={details.icon} />
      </div>
      <p className="overview-eyebrow">WORKSPACE</p>
      <h1>{details.title}</h1>
      <p className="section-page-description">{details.description}</p>
      <div className="section-coming-soon">
        <span className="coming-soon-dot" aria-hidden="true" />
        This section is ready for your business data. We&apos;ll connect it to
        Supabase as we build out Orbis.
      </div>
    </section>
  );
}
