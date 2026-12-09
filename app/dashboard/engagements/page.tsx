import { redirect } from "next/navigation";
import { EngagementManagement } from "@/components/consulting/engagement-management";
import { getActiveBusinessContext } from "@/lib/business-workspace";

export default async function EngagementsPage() {
  const context = await getActiveBusinessContext("engagements");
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

  const [engagementsResult, tasksResult, customersResult, teamResult] =
    await Promise.all([
      context.supabase
        .from("engagements")
        .select("*")
        .eq("business_id", context.businessId)
        .order("deadline", { ascending: true })
        .order("created_at", { ascending: false }),
      context.supabase
        .from("engagement_tasks")
        .select("id, engagement_id, status")
        .eq("business_id", context.businessId),
      context.supabase
        .from("customers")
        .select("id, name")
        .eq("business_id", context.businessId)
        .order("name", { ascending: true }),
      context.supabase.rpc("get_business_team_members", {
        p_business_id: context.businessId,
      }),
    ]);

  const loadError =
    engagementsResult.error?.message ??
    tasksResult.error?.message ??
    customersResult.error?.message ??
    teamResult.error?.message ??
    null;

  return (
    <EngagementManagement
      canManage={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      clients={customersResult.data ?? []}
      engagements={engagementsResult.data ?? []}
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
