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
    industryKey: formData.get("industryKey"),
    description: formData.get("description") ?? "",
  });

  if (!parsed.success) {
    const errors = parsed.error.flatten().fieldErrors;
    return {
      success: false,
      fieldErrors: {
        name: errors.name?.[0],
        industryKey: errors.industryKey?.[0],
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

  const { data: businessId, error: createError } = await supabase.rpc(
    "create_business_for_industry",
    {
      p_name: parsed.data.name,
      p_industry_key: parsed.data.industryKey,
      p_description: parsed.data.description,
    },
  );

  if (createError) {
    if (createError.code === "PGRST202") {
      return {
        success: false,
        message:
          "The business-creation database update is not installed yet. Apply the latest Supabase migration, then try again.",
      };
    }
    if (createError.code === "42501") {
      return {
        success: false,
        message: "Your session could not be verified. Sign in again to continue.",
      };
    }
    if (createError.code === "22023") {
      return { success: false, message: createError.message };
    }
    if (createError.code === "55000") {
      return {
        success: false,
        message:
          "The selected industry template is not configured correctly. Please contact support.",
      };
    }
    console.error("[Onboarding] Business creation failed.", {
      code: createError.code,
    });
    return {
      success: false,
      message: "We couldn't create your business. Please try again.",
    };
  }
  if (!businessId) {
    return {
      success: false,
      message: "The business could not be created. Please try again.",
    };
  }

  const cookieStore = await cookies();
  cookieStore.set(ACTIVE_BUSINESS_COOKIE, businessId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });

  return { success: true, businessId };
}
