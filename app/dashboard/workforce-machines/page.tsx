import { redirect } from "next/navigation";
import { WorkforceMachinesManagement } from "@/components/manufacturing/workforce-machines-management";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import type {
  MachineRecord,
  ProductionOrder,
  ProductionWorkerRecord,
} from "@/lib/validations/manufacturing";

export default async function WorkforceMachinesPage() {
  const context = await getActiveBusinessContext("workforce-machines");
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

  const [machinesResult, workersResult, ordersResult, teamResult] =
    await Promise.all([
      context.supabase
        .from("machines")
        .select("*")
        .eq("business_id", context.businessId)
        .order("name", { ascending: true }),
      context.supabase
        .from("production_workers")
        .select("*")
        .eq("business_id", context.businessId)
        .order("full_name", { ascending: true }),
      context.supabase
        .from("production_orders")
        .select("*")
        .eq("business_id", context.businessId)
        .in("status", ["planned", "in_progress"])
        .order("deadline", { ascending: true }),
      context.supabase.rpc("get_business_team_members", {
        p_business_id: context.businessId,
      }),
    ]);

  const loadError =
    machinesResult.error?.message ??
    workersResult.error?.message ??
    ordersResult.error?.message ??
    teamResult.error?.message ??
    null;

  const machines: MachineRecord[] = (machinesResult.data ?? []).map((row) => ({
    id: row.id,
    businessId: row.business_id,
    name: row.name,
    code: row.code,
    workCenter: row.work_center,
    status: row.status,
    hourlyOperatingCost: Number(row.hourly_operating_cost),
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));

  const workers: ProductionWorkerRecord[] = (workersResult.data ?? []).map(
    (row) => ({
      id: row.id,
      businessId: row.business_id,
      userId: row.user_id,
      fullName: row.full_name,
      roleTitle: row.role_title,
      shift: row.shift,
      hourlyRate: Number(row.hourly_rate),
      isActive: row.is_active,
      responsibilities: row.responsibilities,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }),
  );

  const teamMembers = (teamResult.data ?? []).map((member) => ({
    userId: member.user_id,
    name:
      member.full_name?.trim() ||
      member.email?.split("@")[0] ||
      "Team member",
  }));

  return (
    <WorkforceMachinesManagement
      activeOrders={(ordersResult.data ?? []) as ProductionOrder[]}
      canManage={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      loadError={loadError}
      machines={machines}
      teamMembers={teamMembers}
      workers={workers}
    />
  );
}
