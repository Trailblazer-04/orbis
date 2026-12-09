"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import {
  diningTableSchema,
  diningTableStatusSchema,
  reservationStatusSchema,
  tableReservationSchema,
  type DiningTableStatus,
  type ReservationStatus,
} from "@/lib/validations/restaurant";

export type TableActionResult =
  | { success: true; message?: string }
  | { success: false; message: string };

const uuidSchema = z.string().uuid("Choose a valid record.");

async function getTablesContext(adminOnly = false) {
  const context = await getActiveBusinessContext("tables");
  if (context.status === "unauthenticated") {
    return {
      ok: false as const,
      error: "Your session has expired. Sign in again to manage tables.",
    };
  }
  if (context.status === "no-business") {
    return {
      ok: false as const,
      error: "You need a business workspace to manage tables.",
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
      error: "Tables & Reservations is not enabled for this workspace.",
    };
  }
  if (
    adminOnly &&
    context.membership.role !== "owner" &&
    context.membership.role !== "admin"
  ) {
    return {
      ok: false as const,
      error: "Only business owners and admins can configure dining tables.",
    };
  }

  return {
    ok: true as const,
    supabase: context.supabase,
    businessId: context.businessId,
  };
}

function revalidateTablesPaths() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/tables");
  revalidatePath("/dashboard/kitchen");
  revalidatePath("/dashboard/orders");
}

export async function saveDiningTableAction(
  formData: FormData,
): Promise<TableActionResult> {
  const tableIdRaw = String(formData.get("tableId") ?? "").trim();
  if (tableIdRaw) {
    const idCheck = uuidSchema.safeParse(tableIdRaw);
    if (!idCheck.success) {
      return { success: false, message: "Choose a valid table." };
    }
  }

  const parsed = diningTableSchema.safeParse({
    tableNumber: formData.get("tableNumber"),
    section: formData.get("section"),
    capacity: formData.get("capacity"),
    status: formData.get("status") ?? "available",
    notes: formData.get("notes") ?? "",
  });

  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Enter valid table details.",
    };
  }

  const ctx = await getTablesContext(true);
  if (!ctx.ok) {
    return { success: false, message: ctx.error };
  }

  if (tableIdRaw) {
    const { error } = await ctx.supabase
      .from("dining_tables")
      .update({
        table_number: parsed.data.tableNumber,
        section: parsed.data.section,
        capacity: parsed.data.capacity,
        status: parsed.data.status,
        notes: parsed.data.notes,
      })
      .eq("id", tableIdRaw)
      .eq("business_id", ctx.businessId);

    if (error) {
      return {
        success: false,
        message:
          error.code === "23505"
            ? "A table with that number already exists."
            : error.message ?? "Could not update table.",
      };
    }

    revalidateTablesPaths();
    return { success: true, message: "Dining table updated." };
  }

  const { error } = await ctx.supabase.from("dining_tables").insert({
    business_id: ctx.businessId,
    table_number: parsed.data.tableNumber,
    section: parsed.data.section,
    capacity: parsed.data.capacity,
    status: parsed.data.status,
    notes: parsed.data.notes,
  });

  if (error) {
    return {
      success: false,
      message:
        error.code === "23505"
          ? "A table with that number already exists."
          : error.message ?? "Could not create table.",
    };
  }

  revalidateTablesPaths();
  return { success: true, message: "Dining table added." };
}

export async function updateDiningTableStatusAction(
  tableId: string,
  status: DiningTableStatus,
): Promise<TableActionResult> {
  const idCheck = uuidSchema.safeParse(tableId);
  const statusCheck = diningTableStatusSchema.safeParse(status);
  if (!idCheck.success || !statusCheck.success) {
    return { success: false, message: "Invalid table status update." };
  }

  const ctx = await getTablesContext(false);
  if (!ctx.ok) {
    return { success: false, message: ctx.error };
  }

  const { error } = await ctx.supabase
    .from("dining_tables")
    .update({
      status: statusCheck.data,
      current_order_id:
        statusCheck.data === "available" || statusCheck.data === "cleaning"
          ? null
          : undefined,
    })
    .eq("id", idCheck.data)
    .eq("business_id", ctx.businessId);

  if (error) {
    return {
      success: false,
      message: error.message ?? "Could not update table status.",
    };
  }

  revalidateTablesPaths();
  return { success: true, message: "Table status updated." };
}

export async function deleteDiningTableAction(
  tableId: string,
): Promise<TableActionResult> {
  const idCheck = uuidSchema.safeParse(tableId);
  if (!idCheck.success) {
    return { success: false, message: "Choose a valid table." };
  }

  const ctx = await getTablesContext(true);
  if (!ctx.ok) {
    return { success: false, message: ctx.error };
  }

  const { error } = await ctx.supabase
    .from("dining_tables")
    .delete()
    .eq("id", idCheck.data)
    .eq("business_id", ctx.businessId);

  if (error) {
    return {
      success: false,
      message: error.message ?? "Could not remove dining table.",
    };
  }

  revalidateTablesPaths();
  return { success: true, message: "Dining table removed." };
}

export async function createTableReservationAction(
  formData: FormData,
): Promise<TableActionResult> {
  const isWalkIn = formData.get("isWalkIn") === "true";
  const seatNow = formData.get("seatNow") === "true";

  const parsed = tableReservationSchema.safeParse({
    tableId: formData.get("tableId") ?? "",
    customerId: formData.get("customerId") ?? "",
    guestName: formData.get("guestName"),
    guestPhone: formData.get("guestPhone") ?? "",
    partySize: formData.get("partySize"),
    reservationDate: formData.get("reservationDate"),
    startTime: formData.get("startTime"),
    durationMinutes: formData.get("durationMinutes") ?? "90",
    isWalkIn,
    orderId: formData.get("orderId") ?? "",
    notes: formData.get("notes") ?? "",
  });

  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ?? "Enter valid reservation details.",
    };
  }

  const ctx = await getTablesContext(false);
  if (!ctx.ok) {
    return { success: false, message: ctx.error };
  }

  const initialStatus: ReservationStatus = seatNow ? "seated" : "confirmed";

  const { data: inserted, error } = await ctx.supabase
    .from("table_reservations")
    .insert({
      business_id: ctx.businessId,
      table_id: parsed.data.tableId,
      customer_id: parsed.data.customerId,
      guest_name: parsed.data.guestName,
      guest_phone: parsed.data.guestPhone,
      party_size: parsed.data.partySize,
      reservation_date: parsed.data.reservationDate,
      start_time: parsed.data.startTime,
      duration_minutes: parsed.data.durationMinutes,
      status: "confirmed",
      is_walk_in: parsed.data.isWalkIn,
      order_id: parsed.data.orderId,
      notes: parsed.data.notes,
    })
    .select("id")
    .single();

  if (error || !inserted) {
    return {
      success: false,
      message: error?.message ?? "Could not create reservation.",
    };
  }

  if (initialStatus === "seated") {
    const { error: transitionError } = await ctx.supabase.rpc(
      "transition_table_reservation",
      {
        p_business_id: ctx.businessId,
        p_reservation_id: inserted.id,
        p_next_status: "seated",
      },
    );

    if (transitionError) {
      return {
        success: false,
        message:
          transitionError.message ?? "Reservation saved, but could not seat.",
      };
    }
  }

  revalidateTablesPaths();
  return {
    success: true,
    message: seatNow
      ? "Guest seated and table marked occupied."
      : "Reservation confirmed.",
  };
}

export async function transitionTableReservationAction(
  reservationId: string,
  nextStatus: ReservationStatus,
): Promise<TableActionResult> {
  const idCheck = uuidSchema.safeParse(reservationId);
  const statusCheck = reservationStatusSchema.safeParse(nextStatus);
  if (!idCheck.success || !statusCheck.success) {
    return { success: false, message: "Invalid reservation update." };
  }

  const ctx = await getTablesContext(false);
  if (!ctx.ok) {
    return { success: false, message: ctx.error };
  }

  const { error } = await ctx.supabase.rpc("transition_table_reservation", {
    p_business_id: ctx.businessId,
    p_reservation_id: idCheck.data,
    p_next_status: statusCheck.data,
  });

  if (error) {
    return {
      success: false,
      message: error.message ?? "Could not update reservation.",
    };
  }

  revalidateTablesPaths();
  return { success: true, message: "Reservation status updated." };
}
