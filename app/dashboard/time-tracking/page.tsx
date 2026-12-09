import { redirect } from "next/navigation";
import { TimeTracking } from "@/components/consulting/time-tracking";
import { getActiveBusinessContext } from "@/lib/business-workspace";

export default async function TimeTrackingPage() {
  const context = await getActiveBusinessContext("time-tracking");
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

  const canViewAll =
    context.membership.role === "owner" ||
    context.membership.role === "admin";

  const [entriesResult, engagementsResult, tasksResult, teamResult] =
    await Promise.all([
      context.supabase
        .from("time_entries")
        .select("*")
        .eq("business_id", context.businessId)
        .order("entry_date", { ascending: false })
        .order("created_at", { ascending: false }),
      context.supabase
        .from("engagements")
        .select("id, engagement_number, title, client_name, hourly_rate, status")
        .eq("business_id", context.businessId)
        .order("deadline", { ascending: true }),
      context.supabase
        .from("engagement_tasks")
        .select("id, engagement_id, title, assigned_to")
        .eq("business_id", context.businessId)
        .order("title", { ascending: true }),
      context.supabase.rpc("get_business_team_members", {
        p_business_id: context.businessId,
      }),
    ]);

  const loadError =
    entriesResult.error?.message ??
    engagementsResult.error?.message ??
    tasksResult.error?.message ??
    teamResult.error?.message ??
    null;

  return (
    <TimeTracking
      canViewAll={canViewAll}
      currentUserId={context.user.id}
      engagements={engagementsResult.data ?? []}
      entries={entriesResult.data ?? []}
      loadError={loadError}
      staff={(teamResult.data ?? []).map((member) => ({
        userId: member.user_id,
        name:
          member.full_name?.trim() ||
          member.email?.split("@")[0] ||
          "Consultant",
      }))}
      tasks={tasksResult.data ?? []}
    />
  );
}
