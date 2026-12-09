import { redirect } from "next/navigation";
import { TeamManagement } from "@/components/team/team-management";
import { getActiveBusinessContext } from "@/lib/business-workspace";

export default async function TeamPage() {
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

  const canManage =
    context.membership.role === "owner" || context.membership.role === "admin";

  const [membersResult, invitationsResult] = await Promise.all([
    context.supabase.rpc("get_business_team_members", {
      p_business_id: context.businessId,
    }),
    canManage
      ? context.supabase
          .from("business_invitations")
          .select("id, email, role, token, status, expires_at, created_at")
          .eq("business_id", context.businessId)
          .eq("status", "pending")
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
  ]);

  const loadError =
    membersResult.error?.message ?? invitationsResult.error?.message ?? null;

  return (
    <TeamManagement
      canManage={canManage}
      currentUserId={context.user.id}
      currentUserRole={context.membership.role}
      invitations={invitationsResult.data ?? []}
      loadError={loadError}
      members={membersResult.data ?? []}
    />
  );
}
