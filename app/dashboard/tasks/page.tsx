import { redirect } from "next/navigation";
import { TaskManagement } from "@/components/consulting/task-management";
import { getActiveBusinessContext } from "@/lib/business-workspace";

export default async function TasksPage() {
  const context = await getActiveBusinessContext("tasks");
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

  const [tasksResult, commentsResult, engagementsResult, teamResult] =
    await Promise.all([
      context.supabase
        .from("engagement_tasks")
        .select("*")
        .eq("business_id", context.businessId)
        .order("due_date", { ascending: true, nullsFirst: false })
        .order("created_at", { ascending: false }),
      context.supabase
        .from("task_comments")
        .select("*")
        .eq("business_id", context.businessId)
        .order("created_at", { ascending: true }),
      context.supabase
        .from("engagements")
        .select("id, engagement_number, title, client_name, status")
        .eq("business_id", context.businessId)
        .order("deadline", { ascending: true }),
      context.supabase.rpc("get_business_team_members", {
        p_business_id: context.businessId,
      }),
    ]);

  const loadError =
    tasksResult.error?.message ??
    commentsResult.error?.message ??
    engagementsResult.error?.message ??
    teamResult.error?.message ??
    null;

  return (
    <TaskManagement
      canManage={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      comments={commentsResult.data ?? []}
      currentUserId={context.user.id}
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
