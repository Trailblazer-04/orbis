import { redirect } from "next/navigation";
import { CustomerManagement } from "@/components/customers/customer-management";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import type { Customer } from "@/lib/validations/customer";

export default async function CustomersPage() {
  const context = await getActiveBusinessContext("customers");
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
    .from("customers")
    .select("*")
    .eq("business_id", context.businessId)
    .order("created_at", { ascending: false });

  return (
    <CustomerManagement
      canManage={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      customers={data ?? []}
      loadError={error?.message ?? null}
    />
  );
}
