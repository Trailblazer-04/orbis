import { redirect } from "next/navigation";
import { AppointmentManagement } from "@/components/appointments/appointment-management";
import { getActiveBusinessContext } from "@/lib/business-workspace";

export default async function AppointmentsPage() {
  const context = await getActiveBusinessContext("appointments");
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

  const [appointmentsResult, customersResult, servicesResult, teamResult] =
    await Promise.all([
      context.supabase
        .from("appointments")
        .select("*")
        .eq("business_id", context.businessId)
        .order("scheduled_date", { ascending: false })
        .order("start_time", { ascending: true }),
      context.supabase
        .from("customers")
        .select("id, name, email, phone")
        .eq("business_id", context.businessId)
        .order("name", { ascending: true }),
      context.supabase
        .from("services")
        .select("id, name, category, price, duration_minutes, is_active")
        .eq("business_id", context.businessId)
        .order("name", { ascending: true }),
      context.supabase.rpc("get_business_team_members", {
        p_business_id: context.businessId,
      }),
    ]);

  const loadError =
    appointmentsResult.error?.message ??
    customersResult.error?.message ??
    servicesResult.error?.message ??
    teamResult.error?.message ??
    null;

  return (
    <AppointmentManagement
      appointments={appointmentsResult.data ?? []}
      canManage={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      customers={customersResult.data ?? []}
      loadError={loadError}
      services={servicesResult.data ?? []}
      staff={(teamResult.data ?? []).map((member) => ({
        userId: member.user_id,
        name:
          member.full_name?.trim() ||
          member.email?.split("@")[0] ||
          "Team member",
        role: member.role,
      }))}
    />
  );
}
