"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import {
  kitchenTicketStatusSchema,
  updateKitchenTicketSchema,
  type KitchenTicketStatus,
} from "@/lib/validations/restaurant";

export type KitchenActionResult =
  | { success: true; message?: string }
  | { success: false; message: string };

const uuidSchema = z.string().uuid("Choose a valid kitchen ticket.");

async function getKitchenMemberContext() {
  const context = await getActiveBusinessContext("kitchen");
  if (context.status === "unauthenticated") {
    return {
      ok: false as const,
      error: "Your session has expired. Sign in again to manage the kitchen queue.",
    };
  }
  if (context.status === "no-business") {
    return {
      ok: false as const,
      error: "You need a business workspace to manage kitchen orders.",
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
      error: "Kitchen & Orders is not enabled for this workspace.",
    };
  }

  return {
    ok: true as const,
    supabase: context.supabase,
    businessId: context.businessId,
  };
}

function revalidateKitchenPaths() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/kitchen");
  revalidatePath("/dashboard/orders");
  revalidatePath("/dashboard/restaurant-analytics");
  revalidatePath("/dashboard/inventory");
}

export async function transitionKitchenTicketAction(
  ticketId: string,
  nextStatus: KitchenTicketStatus,
): Promise<KitchenActionResult> {
  const idCheck = uuidSchema.safeParse(ticketId);
  const statusCheck = kitchenTicketStatusSchema.safeParse(nextStatus);
  if (!idCheck.success || !statusCheck.success) {
    return { success: false, message: "Invalid kitchen status transition." };
  }

  const ctx = await getKitchenMemberContext();
  if (!ctx.ok) {
    return { success: false, message: ctx.error };
  }

  const { error } = await ctx.supabase.rpc("transition_kitchen_ticket", {
    p_business_id: ctx.businessId,
    p_ticket_id: idCheck.data,
    p_next_status: statusCheck.data,
  });

  if (error) {
    return {
      success: false,
      message: error.message ?? "Could not update kitchen ticket status.",
    };
  }

  revalidateKitchenPaths();
  return { success: true, message: "Kitchen ticket updated." };
}

export async function updateKitchenTicketAction(
  formData: FormData,
): Promise<KitchenActionResult> {
  const parsed = updateKitchenTicketSchema.safeParse({
    ticketId: formData.get("ticketId"),
    priority: formData.get("priority"),
    station: formData.get("station") ?? "",
    tableOrChannel: formData.get("tableOrChannel") ?? "",
    targetPrepMinutes: formData.get("targetPrepMinutes") ?? "15",
    assignedCook: formData.get("assignedCook") ?? "",
    kitchenNotes: formData.get("kitchenNotes") ?? "",
  });

  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ?? "Enter valid kitchen ticket details.",
    };
  }

  const ctx = await getKitchenMemberContext();
  if (!ctx.ok) {
    return { success: false, message: ctx.error };
  }

  const { error } = await ctx.supabase
    .from("kitchen_tickets")
    .update({
      priority: parsed.data.priority,
      station: parsed.data.station,
      table_or_channel: parsed.data.tableOrChannel,
      target_prep_minutes: parsed.data.targetPrepMinutes,
      assigned_cook: parsed.data.assignedCook,
      kitchen_notes: parsed.data.kitchenNotes,
    })
    .eq("id", parsed.data.ticketId)
    .eq("business_id", ctx.businessId);

  if (error) {
    return {
      success: false,
      message: error.message ?? "Could not save kitchen ticket details.",
    };
  }

  revalidateKitchenPaths();
  return { success: true, message: "Kitchen ticket details saved." };
}
