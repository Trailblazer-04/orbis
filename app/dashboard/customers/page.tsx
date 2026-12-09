import { redirect } from "next/navigation";
import { CustomerManagement } from "@/components/customers/customer-management";
import { getActiveBusinessContext } from "@/lib/business-workspace";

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

  const enabledModules = new Set(context.enabledModuleKeys);
  const isServiceBusiness =
    enabledModules.has("appointments") && !enabledModules.has("orders");

  const [customersResult, appointmentsResult] = await Promise.all([
    context.supabase
      .from("customers")
      .select("*")
      .eq("business_id", context.businessId)
      .order("created_at", { ascending: false }),
    isServiceBusiness
      ? context.supabase
          .from("appointments")
          .select(
            "id, customer_id, appointment_number, service_name, scheduled_date, start_time, status, price, amount_paid",
          )
          .eq("business_id", context.businessId)
          .order("scheduled_date", { ascending: false })
          .order("start_time", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
  ]);

  return (
    <CustomerManagement
      appointments={appointmentsResult.data ?? []}
      canManage={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      customers={customersResult.data ?? []}
      isServiceBusiness={isServiceBusiness}
      loadError={
        customersResult.error?.message ??
        appointmentsResult.error?.message ??
        null
      }
    />
  );
}
