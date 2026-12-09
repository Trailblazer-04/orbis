"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import {
  serviceIdSchema,
  serviceSchema,
  type ServiceActionResult,
  type ServiceInput,
} from "@/lib/validations/service";

async function getServiceManager() {
  const context = await getActiveBusinessContext("services");
  if (context.status === "unauthenticated") {
    return {
      error: "Your session has expired. Sign in again to manage services.",
    } as const;
  }
  if (context.status === "no-business") {
    return {
      error: "You need a business workspace to manage services.",
    } as const;
  }
  if (context.status === "error") {
    return { error: context.error.message } as const;
  }
  if (context.status === "module-disabled") {
    return { error: "Services is not enabled for this workspace." } as const;
  }
  if (
    context.membership.role !== "owner" &&
    context.membership.role !== "admin"
  ) {
    return {
      error: "Only business owners and admins can manage services.",
    } as const;
  }

  return {
    supabase: context.supabase,
    businessId: context.businessId,
  } as const;
}

function parseService(formData: FormData) {
  return serviceSchema.safeParse({
    name: formData.get("name"),
    category: formData.get("category"),
    description: formData.get("description") ?? "",
    price: formData.get("price"),
    durationMinutes: formData.get("durationMinutes"),
    isActive: formData.get("isActive") === "on",
  });
}

function getFieldErrors(error: z.ZodError) {
  const fieldErrors: NonNullable<
    Extract<ServiceActionResult, { success: false }>["fieldErrors"]
  > = {};

  for (const issue of error.issues) {
    switch (issue.path[0]) {
      case "name":
        fieldErrors.name ??= issue.message;
        break;
      case "category":
        fieldErrors.category ??= issue.message;
        break;
      case "description":
        fieldErrors.description ??= issue.message;
        break;
      case "price":
        fieldErrors.price ??= issue.message;
        break;
      case "durationMinutes":
        fieldErrors.durationMinutes ??= issue.message;
        break;
    }
  }

  return fieldErrors;
}

function serviceValues(input: ServiceInput) {
  return {
    name: input.name,
    category: input.category,
    description: input.description,
    price: input.price,
    duration_minutes: input.durationMinutes,
    is_active: input.isActive,
  };
}

function revalidateServicePaths() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/services");
  revalidatePath("/dashboard/appointments");
}

export async function createServiceAction(
  formData: FormData,
): Promise<ServiceActionResult> {
  const parsed = parseService(formData);
  if (!parsed.success) {
    return { success: false, fieldErrors: getFieldErrors(parsed.error) };
  }

  const manager = await getServiceManager();
  if ("error" in manager) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase
    .from("services")
    .insert({
      business_id: manager.businessId,
      ...serviceValues(parsed.data),
    })
    .select("*")
    .single();

  if (error) {
    return { success: false, message: error.message };
  }

  revalidateServicePaths();
  return { success: true, service: data };
}

export async function updateServiceAction(
  serviceId: string,
  formData: FormData,
): Promise<ServiceActionResult> {
  const idResult = serviceIdSchema.safeParse(serviceId);
  if (!idResult.success) {
    return { success: false, message: "Invalid service." };
  }

  const parsed = parseService(formData);
  if (!parsed.success) {
    return { success: false, fieldErrors: getFieldErrors(parsed.error) };
  }

  const manager = await getServiceManager();
  if ("error" in manager) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase
    .from("services")
    .update(serviceValues(parsed.data))
    .eq("id", idResult.data)
    .eq("business_id", manager.businessId)
    .select("*")
    .maybeSingle();

  if (error) {
    return { success: false, message: error.message };
  }
  if (!data) {
    return {
      success: false,
      message: "This service could not be found in your business.",
    };
  }

  revalidateServicePaths();
  return { success: true, service: data };
}

export async function deleteServiceAction(
  serviceId: string,
): Promise<ServiceActionResult> {
  const idResult = serviceIdSchema.safeParse(serviceId);
  if (!idResult.success) {
    return { success: false, message: "Invalid service." };
  }

  const manager = await getServiceManager();
  if ("error" in manager) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase
    .from("services")
    .delete()
    .eq("id", idResult.data)
    .eq("business_id", manager.businessId)
    .select("id")
    .maybeSingle();

  if (error) {
    if (error.code === "23503") {
      return {
        success: false,
        message:
          "This service is linked to existing appointments. Mark it as inactive instead of deleting it.",
      };
    }
    return { success: false, message: error.message };
  }
  if (!data) {
    return {
      success: false,
      message: "This service could not be found in your business.",
    };
  }

  revalidateServicePaths();
  return { success: true };
}
