"use server";

import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { ACTIVE_BUSINESS_COOKIE } from "@/lib/business-workspace";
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

  const { data: business, error: insertError } = await supabase
    .from("businesses")
    .insert({
      name: parsed.data.name,
      business_type: parsed.data.businessType,
      description: parsed.data.description,
      created_by: user.id,
    })
    .select("id")
    .single();

  if (insertError) {
    return { success: false, message: insertError.message };
  }

  const cookieStore = await cookies();
  cookieStore.set(ACTIVE_BUSINESS_COOKIE, business.id, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });

  return { success: true };
}
