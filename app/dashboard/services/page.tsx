import { redirect } from "next/navigation";
import { ServiceManagement } from "@/components/services/service-management";
import { getActiveBusinessContext } from "@/lib/business-workspace";

export default async function ServicesPage() {
  const context = await getActiveBusinessContext("services");
  if (context.status === "unauthenticated") {
    redirect("/login");
  }
  if (context.status === "no-business") {
    redirect("/onboarding");
  }
  if (context.status === "module-disabled") {
    redirect("/dashboard");
  }
  if (context.status === "error") {
    throw context.error;
  }

  const { data, error } = await context.supabase
    .from("services")
    .select("*")
    .eq("business_id", context.businessId)
    .order("created_at", { ascending: false });

  return (
    <ServiceManagement
      canManage={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      loadError={error?.message ?? null}
      services={data ?? []}
    />
  );
}
