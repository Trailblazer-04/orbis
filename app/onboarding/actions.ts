"use server";

import { createClient } from "@/lib/supabase/server";
import {
  businessOnboardingSchema,
  type BusinessOnboardingResult,
} from "@/lib/validations/business";

export async function createBusinessAction(
  formData: FormData,
): Promise<BusinessOnboardingResult> {
  const parsed = businessOnboardingSchema.safeParse({
    name: formData.get("name"),
    businessType: formData.get("businessType"),
    description: formData.get("description") ?? "",
  });

  if (!parsed.success) {
    const errors = parsed.error.flatten().fieldErrors;
    return {
      success: false,
      fieldErrors: {
        name: errors.name?.[0],
        businessType: errors.businessType?.[0],
        description: errors.description?.[0],
      },
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      success: false,
      message: "Your session has expired. Sign in again to continue.",
    };
  }

  const { data: existingMembership, error: membershipError } = await supabase
    .from("business_members")
    .select("business_id")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  if (membershipError) {
    return { success: false, message: membershipError.message };
  }

  if (existingMembership) {
    return { success: true };
  }

  const { error: insertError } = await supabase.from("businesses").insert({
    name: parsed.data.name,
    business_type: parsed.data.businessType,
    description: parsed.data.description,
  });

  if (insertError) {
    return { success: false, message: insertError.message };
  }

  return { success: true };
}
