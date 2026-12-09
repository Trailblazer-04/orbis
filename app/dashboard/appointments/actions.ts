"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import {
  appointmentIdSchema,
  appointmentSchema,
  appointmentStatusSchema,
  type AppointmentActionResult,
} from "@/lib/validations/appointment";

const amountSchema = z
  .string()
  .trim()
  .regex(/^\d{1,10}(?:\.\d{1,2})?$/, "Enter a valid amount with up to 2 decimals.")
  .transform(Number)
  .refine(
    (value) => Number.isFinite(value) && value >= 0 && value <= 9_999_999_999.99,
    "Amount is too large.",
  );

async function getAppointmentManager() {
  const context = await getActiveBusinessContext("appointments");
  if (context.status === "unauthenticated") {
    return {
      error: "Your session has expired. Sign in again to manage appointments.",
    } as const;
  }
  if (context.status === "no-business") {
    return {
      error: "You need a business workspace to manage appointments.",
    } as const;
  }
  if (context.status === "error") {
    return { error: context.error.message } as const;
  }
  if (context.status === "module-disabled") {
    return { error: "Appointments is not enabled for this workspace." } as const;
  }
  if (
    context.membership.role !== "owner" &&
    context.membership.role !== "admin"
  ) {
    return {
      error: "Only business owners and admins can manage appointments.",
    } as const;
  }

  return {
    supabase: context.supabase,
    businessId: context.businessId,
  } as const;
}

function getFieldErrors(error: z.ZodError) {
  const fieldErrors: NonNullable<
    Extract<AppointmentActionResult, { success: false }>["fieldErrors"]
  > = {};

  for (const issue of error.issues) {
    switch (issue.path[0]) {
      case "customerId":
        fieldErrors.customerId ??= issue.message;
        break;
      case "serviceId":
        fieldErrors.serviceId ??= issue.message;
        break;
      case "assignedTo":
        fieldErrors.assignedTo ??= issue.message;
        break;
      case "scheduledDate":
        fieldErrors.scheduledDate ??= issue.message;
        break;
      case "startTime":
        fieldErrors.startTime ??= issue.message;
        break;
      case "amountPaid":
        fieldErrors.amountPaid ??= issue.message;
        break;
      case "notes":
        fieldErrors.notes ??= issue.message;
        break;
    }
  }

  return fieldErrors;
}

function revalidateAppointmentPaths() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/appointments");
  revalidatePath("/dashboard/services");
  revalidatePath("/dashboard/customers");
}

export async function saveAppointmentAction(
  appointmentId: string | null,
  formData: FormData,
): Promise<AppointmentActionResult> {
  let validatedId: string | null = null;
  if (appointmentId !== null) {
    const idResult = appointmentIdSchema.safeParse(appointmentId);
    if (!idResult.success) {
      return { success: false, message: "Invalid appointment." };
    }
    validatedId = idResult.data;
  }

  const parsed = appointmentSchema.safeParse({
    customerId: formData.get("customerId"),
    serviceId: formData.get("serviceId"),
    assignedTo: formData.get("assignedTo") ?? "",
    scheduledDate: formData.get("scheduledDate"),
    startTime: formData.get("startTime"),
    amountPaid: formData.get("amountPaid") ?? "0",
    notes: formData.get("notes") ?? "",
  });

  if (!parsed.success) {
    return {
      success: false,
      message: "Please correct the highlighted appointment details.",
      fieldErrors: getFieldErrors(parsed.error),
    };
  }

  const manager = await getAppointmentManager();
  if ("error" in manager) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase.rpc("save_appointment", {
    p_business_id: manager.businessId,
    p_appointment_id: validatedId,
    p_customer_id: parsed.data.customerId,
    p_service_id: parsed.data.serviceId,
    p_assigned_to: parsed.data.assignedTo,
    p_scheduled_date: parsed.data.scheduledDate,
    p_start_time: parsed.data.startTime,
    p_amount_paid: parsed.data.amountPaid,
    p_notes: parsed.data.notes,
  });

  if (error || !data) {
    return {
      success: false,
      message:
        error?.message ?? "The appointment could not be saved. Please try again.",
    };
  }

  revalidateAppointmentPaths();
  return { success: true, appointment: data };
}

export async function changeAppointmentStatusAction(
  appointmentId: string,
  formData: FormData,
): Promise<AppointmentActionResult> {
  const idResult = appointmentIdSchema.safeParse(appointmentId);
  if (!idResult.success) {
    return { success: false, message: "Invalid appointment." };
  }

  const statusResult = appointmentStatusSchema.safeParse(formData.get("status"));
  const amountResult = amountSchema.safeParse(formData.get("amountPaid"));
  if (!statusResult.success) {
    return { success: false, message: "Choose a valid appointment status." };
  }
  if (!amountResult.success) {
    return {
      success: false,
      message:
        amountResult.error.issues[0]?.message ?? "Enter a valid amount paid.",
    };
  }

  const manager = await getAppointmentManager();
  if ("error" in manager) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase.rpc(
    "update_appointment_status",
    {
      p_business_id: manager.businessId,
      p_appointment_id: idResult.data,
      p_status: statusResult.data,
      p_amount_paid: amountResult.data,
    },
  );

  if (error || !data) {
    return {
      success: false,
      message:
        error?.message ??
        "The appointment could not be updated. Please refresh and try again.",
    };
  }

  revalidateAppointmentPaths();
  return { success: true, appointment: data };
}
