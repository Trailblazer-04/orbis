"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  customerIdSchema,
  customerSchema,
  type CustomerActionResult,
} from "@/lib/validations/customer";

async function getCustomerManager() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      error: "Your session has expired. Sign in again to manage customers.",
    } as const;
  }

  const { data: membership, error: membershipError } = await supabase
    .from("business_members")
    .select("business_id, role")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true })
    .order("business_id", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (membershipError) {
    return { error: membershipError.message } as const;
  }

  if (!membership) {
    return { error: "You need a business workspace to manage customers." } as const;
  }

  if (membership.role !== "owner" && membership.role !== "admin") {
    return {
      error: "Only business owners and admins can manage customer records.",
    } as const;
  }

  return { supabase, businessId: membership.business_id } as const;
}

function getCustomerInput(formData: FormData) {
  return customerSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email") ?? "",
    phone: formData.get("phone") ?? "",
  });
}

function getFieldErrors(error: z.ZodError) {
  const fieldErrors: {
    name?: string;
    email?: string;
    phone?: string;
  } = {};

  for (const issue of error.issues) {
    const field = issue.path[0];
    if (
      (field === "name" || field === "email" || field === "phone") &&
      !fieldErrors[field]
    ) {
      fieldErrors[field] = issue.message;
    }
  }

  return fieldErrors;
}

export async function createCustomer(
  formData: FormData,
): Promise<CustomerActionResult> {
  const parsed = getCustomerInput(formData);
  if (!parsed.success) {
    return { success: false, fieldErrors: getFieldErrors(parsed.error) };
  }

  const manager = await getCustomerManager();
  if ("error" in manager) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase
    .from("customers")
    .insert({
      business_id: manager.businessId,
      ...parsed.data,
    })
    .select("*")
    .single();

  if (error) {
    return { success: false, message: error.message };
  }

  revalidatePath("/dashboard/customers");
  return { success: true, customer: data };
}

export async function updateCustomer(
  customerId: string,
  formData: FormData,
): Promise<CustomerActionResult> {
  const idResult = customerIdSchema.safeParse(customerId);
  if (!idResult.success) {
    return { success: false, message: "Invalid customer." };
  }

  const parsed = getCustomerInput(formData);
  if (!parsed.success) {
    return { success: false, fieldErrors: getFieldErrors(parsed.error) };
  }

  const manager = await getCustomerManager();
  if ("error" in manager) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase
    .from("customers")
    .update(parsed.data)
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
      message: "This customer could not be found in your business.",
    };
  }

  revalidatePath("/dashboard/customers");
  return { success: true, customer: data };
}

export async function deleteCustomer(
  customerId: string,
): Promise<CustomerActionResult> {
  const idResult = customerIdSchema.safeParse(customerId);
  if (!idResult.success) {
    return { success: false, message: "Invalid customer." };
  }

  const manager = await getCustomerManager();
  if ("error" in manager) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase
    .from("customers")
    .delete()
    .eq("id", idResult.data)
    .eq("business_id", manager.businessId)
    .select("id")
    .maybeSingle();

  if (error) {
    return { success: false, message: error.message };
  }
  if (!data) {
    return {
      success: false,
      message: "This customer could not be found in your business.",
    };
  }

  revalidatePath("/dashboard/customers");
  return { success: true };
}
