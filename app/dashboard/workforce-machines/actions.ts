"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import {
  assignProductionResourcesSchema,
  machineSchema,
  productionWorkerSchema,
} from "@/lib/validations/manufacturing";

export type WorkforceActionResult =
  | { success: true; message?: string }
  | { success: false; message: string };

const uuidSchema = z.string().uuid("Choose a valid record.");

async function getWorkforceManager() {
  const context = await getActiveBusinessContext("workforce-machines");
  if (context.status === "unauthenticated") {
    return {
      ok: false as const,
      error: "Your session has expired. Sign in again to manage workforce and machines.",
    };
  }
  if (context.status === "no-business") {
    return {
      ok: false as const,
      error: "You need a business workspace to manage workforce and machines.",
    };
  }
  if (context.status === "error") {
    return {
      ok: false as const,
      error: context.error.message ?? "The active workspace could not be loaded.",
    };
  }
  if (context.status === "module-disabled") {
    return {
      ok: false as const,
      error: "Workforce & Machines is not enabled for this workspace.",
    };
  }
  if (
    context.membership.role !== "owner" &&
    context.membership.role !== "admin"
  ) {
    return {
      ok: false as const,
      error: "Only business owners and admins can manage workers, machines, and assignments.",
    };
  }

  return {
    ok: true as const,
    supabase: context.supabase,
    businessId: context.businessId,
  };
}

function revalidateWorkforcePaths() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/workforce-machines");
  revalidatePath("/dashboard/production");
  revalidatePath("/dashboard/production-costing");
}

export async function saveMachineAction(
  formData: FormData,
): Promise<WorkforceActionResult> {
  const machineIdRaw = String(formData.get("machineId") ?? "").trim();
  if (machineIdRaw) {
    const idCheck = uuidSchema.safeParse(machineIdRaw);
    if (!idCheck.success) {
      return { success: false, message: "Choose a valid machine." };
    }
  }

  const parsed = machineSchema.safeParse({
    name: formData.get("name"),
    code: formData.get("code"),
    workCenter: formData.get("workCenter") ?? "",
    status: formData.get("status"),
    hourlyOperatingCost: formData.get("hourlyOperatingCost") ?? "0",
    notes: formData.get("notes") ?? "",
  });

  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Enter valid machine details.",
    };
  }

  const manager = await getWorkforceManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  if (machineIdRaw) {
    const { error } = await manager.supabase
      .from("machines")
      .update({
        name: parsed.data.name,
        code: parsed.data.code,
        work_center: parsed.data.workCenter,
        status: parsed.data.status,
        hourly_operating_cost: parsed.data.hourlyOperatingCost,
        notes: parsed.data.notes,
      })
      .eq("id", machineIdRaw)
      .eq("business_id", manager.businessId);

    if (error) {
      return {
        success: false,
        message:
          error.code === "23505"
            ? "A machine with that code already exists in this workspace."
            : error.message ?? "Could not update machine.",
      };
    }

    revalidateWorkforcePaths();
    return { success: true, message: "Machine updated." };
  }

  const { error } = await manager.supabase.from("machines").insert({
    business_id: manager.businessId,
    name: parsed.data.name,
    code: parsed.data.code,
    work_center: parsed.data.workCenter,
    status: parsed.data.status,
    hourly_operating_cost: parsed.data.hourlyOperatingCost,
    notes: parsed.data.notes,
  });

  if (error) {
    return {
      success: false,
      message:
        error.code === "23505"
          ? "A machine with that code already exists in this workspace."
          : error.message ?? "Could not add machine.",
    };
  }

  revalidateWorkforcePaths();
  return { success: true, message: "Machine added." };
}

export async function deleteMachineAction(
  machineId: string,
): Promise<WorkforceActionResult> {
  const idCheck = uuidSchema.safeParse(machineId);
  if (!idCheck.success) {
    return { success: false, message: "Choose a valid machine." };
  }

  const manager = await getWorkforceManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { error } = await manager.supabase
    .from("machines")
    .delete()
    .eq("id", idCheck.data)
    .eq("business_id", manager.businessId);

  if (error) {
    return {
      success: false,
      message: error.message ?? "Could not delete machine.",
    };
  }

  revalidateWorkforcePaths();
  return { success: true, message: "Machine removed." };
}

export async function saveWorkerAction(
  formData: FormData,
): Promise<WorkforceActionResult> {
  const workerIdRaw = String(formData.get("workerId") ?? "").trim();
  if (workerIdRaw) {
    const idCheck = uuidSchema.safeParse(workerIdRaw);
    if (!idCheck.success) {
      return { success: false, message: "Choose a valid worker." };
    }
  }

  const parsed = productionWorkerSchema.safeParse({
    userId: formData.get("userId") ?? "",
    fullName: formData.get("fullName"),
    roleTitle: formData.get("roleTitle"),
    shift: formData.get("shift"),
    hourlyRate: formData.get("hourlyRate") ?? "0",
    isActive: formData.get("isActive") === "true",
    responsibilities: formData.get("responsibilities") ?? "",
  });

  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Enter valid worker details.",
    };
  }

  const manager = await getWorkforceManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  if (workerIdRaw) {
    const { error } = await manager.supabase
      .from("production_workers")
      .update({
        user_id: parsed.data.userId,
        full_name: parsed.data.fullName,
        role_title: parsed.data.roleTitle,
        shift: parsed.data.shift,
        hourly_rate: parsed.data.hourlyRate,
        is_active: parsed.data.isActive,
        responsibilities: parsed.data.responsibilities,
      })
      .eq("id", workerIdRaw)
      .eq("business_id", manager.businessId);

    if (error) {
      return {
        success: false,
        message: error.message ?? "Could not update worker.",
      };
    }

    revalidateWorkforcePaths();
    return { success: true, message: "Worker updated." };
  }

  const { error } = await manager.supabase.from("production_workers").insert({
    business_id: manager.businessId,
    user_id: parsed.data.userId,
    full_name: parsed.data.fullName,
    role_title: parsed.data.roleTitle,
    shift: parsed.data.shift,
    hourly_rate: parsed.data.hourlyRate,
    is_active: parsed.data.isActive,
    responsibilities: parsed.data.responsibilities,
  });

  if (error) {
    return {
      success: false,
      message: error.message ?? "Could not add worker.",
    };
  }

  revalidateWorkforcePaths();
  return { success: true, message: "Worker added." };
}

export async function deleteWorkerAction(
  workerId: string,
): Promise<WorkforceActionResult> {
  const idCheck = uuidSchema.safeParse(workerId);
  if (!idCheck.success) {
    return { success: false, message: "Choose a valid worker." };
  }

  const manager = await getWorkforceManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { error } = await manager.supabase
    .from("production_workers")
    .delete()
    .eq("id", idCheck.data)
    .eq("business_id", manager.businessId);

  if (error) {
    return {
      success: false,
      message: error.message ?? "Could not delete worker.",
    };
  }

  revalidateWorkforcePaths();
  return { success: true, message: "Worker removed." };
}

export async function assignProductionResourcesAction(
  formData: FormData,
): Promise<WorkforceActionResult> {
  const parsed = assignProductionResourcesSchema.safeParse({
    orderId: formData.get("orderId"),
    machineId: formData.get("machineId") ?? "",
    workerId: formData.get("workerId") ?? "",
    scheduledDate: formData.get("scheduledDate") ?? "",
  });

  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Enter valid assignment details.",
    };
  }

  const manager = await getWorkforceManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { error } = await manager.supabase.rpc("assign_production_resources", {
    p_business_id: manager.businessId,
    p_order_id: parsed.data.orderId,
    p_machine_id: parsed.data.machineId,
    p_worker_id: parsed.data.workerId,
    p_scheduled_date: parsed.data.scheduledDate,
  });

  if (error) {
    return {
      success: false,
      message: error.message ?? "Could not assign production resources.",
    };
  }

  revalidateWorkforcePaths();
  return { success: true, message: "Production resources assigned." };
}
