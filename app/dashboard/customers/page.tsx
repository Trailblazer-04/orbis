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
  const isConsultingBusiness =
    enabledModules.has("engagements") && !enabledModules.has("orders");
  const isAgencyBusiness =
    enabledModules.has("campaigns") && !enabledModules.has("orders");
  const hasReturnsModule = enabledModules.has("returns");

  const [
    customersResult,
    appointmentsResult,
    engagementsResult,
    campaignsResult,
    returnsResult,
  ] = await Promise.all([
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
    isConsultingBusiness
      ? context.supabase
          .from("engagements")
          .select(
            "id, customer_id, engagement_number, title, start_date, deadline, status, fee_amount, amount_paid",
          )
          .eq("business_id", context.businessId)
          .order("deadline", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    isAgencyBusiness
      ? context.supabase
          .from("campaigns")
          .select(
            "id, customer_id, campaign_number, name, deadline, status, budget, spent",
          )
          .eq("business_id", context.businessId)
          .order("deadline", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    hasReturnsModule
      ? context.supabase
          .from("order_returns")
          .select(
            "id, customer_id, return_number, reason, status, refund_amount, created_at",
          )
          .eq("business_id", context.businessId)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
  ]);

  return (
    <CustomerManagement
      appointments={appointmentsResult.data ?? []}
      campaigns={campaignsResult.data ?? []}
      canManage={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      customers={customersResult.data ?? []}
      engagements={engagementsResult.data ?? []}
      hasReturnsModule={hasReturnsModule}
      isAgencyBusiness={isAgencyBusiness}
      isConsultingBusiness={isConsultingBusiness}
      isServiceBusiness={isServiceBusiness}
      loadError={
        customersResult.error?.message ??
        appointmentsResult.error?.message ??
        engagementsResult.error?.message ??
        campaignsResult.error?.message ??
        returnsResult.error?.message ??
        null
      }
      returns={returnsResult.data ?? []}
    />
  );
}
