import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import { isModuleAvailable, moduleRegistry } from "@/lib/modules/registry";

export default async function DashboardLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  const context = await getActiveBusinessContext();
  if (context.status === "unauthenticated") {
    redirect("/login");
  }
  if (context.status === "no-business") {
    redirect("/onboarding");
  }
  if (context.status === "error") {
    throw context.error;
  }

  const businessIds = context.memberships.map(
    (membership) => membership.business_id,
  );
  const { data: businesses, error: businessesError } = await context.supabase
    .from("businesses")
    .select("id, name")
    .in("id", businessIds);

  if (businessesError) {
    throw businessesError;
  }

  const businessById = new Map(
    businesses.map((business) => [business.id, business.name]),
  );
  const activeBusinessName = businessById.get(context.businessId);
  if (!activeBusinessName) {
    throw new Error("The selected business workspace could not be loaded.");
  }

  const workspaces = context.memberships.flatMap((membership) => {
    const name = businessById.get(membership.business_id);
    return name
      ? [{ id: membership.business_id, name, role: membership.role }]
      : [];
  });
  const enabledModuleSet = new Set(context.enabledModuleKeys);
  const isRestaurant = context.industryKey === "restaurant";
  const modules = moduleRegistry
    .filter((module) => isModuleAvailable(module, enabledModuleSet))
    .map((module) => {
      if (!isRestaurant) return module;
      if (module.key === "products") {
        return {
          ...module,
          name: "Menu Items",
          description:
            "Manage restaurant menu items, ingredients, and prepared components.",
        };
      }
      if (module.key === "inventory") {
        return {
          ...module,
          name: "Kitchen Stock",
          description:
            "Manage ingredients, prepared components, stock receipts, expiry, and wastage.",
        };
      }
      if (module.key === "bom") {
        return {
          ...module,
          name: "Recipes & Costing",
          description:
            "Define recipe ingredients and unit costs for menu items.",
        };
      }
      if (module.key === "orders") {
        return {
          ...module,
          name: "Orders & Kitchen",
          description:
            "Manage dine-in, takeaway, and delivery orders, billing, and kitchen preparation.",
        };
      }
      return module;
    });

  const fullName = context.user.user_metadata.full_name;
  const userName =
    typeof fullName === "string" && fullName.trim()
      ? fullName.trim()
      : context.user.email?.split("@")[0] || "there";

  return (
    <DashboardShell
      activeBusinessId={context.businessId}
      businessName={activeBusinessName}
      canManageModules={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      industryKey={context.industryKey}
      modules={modules}
      userName={userName}
      workspaces={workspaces}
    >
      {children}
    </DashboardShell>
  );
}
