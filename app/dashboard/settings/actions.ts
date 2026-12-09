"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import {
  ACTIVE_BUSINESS_COOKIE,
  getActiveBusinessContext,
} from "@/lib/business-workspace";
import {
  businessSettingsSchema,
  type BusinessSettingsResult,
} from "@/lib/validations/business";

const deleteConfirmationSchema = z.object({
  confirmationName: z.string(),
});

export async function updateBusinessSettingsAction(
  formData: FormData,
): Promise<BusinessSettingsResult> {
  const parsed = businessSettingsSchema.safeParse({
    name: formData.get("name"),
    description: formData.get("description") ?? "",
  });

  if (!parsed.success) {
    const errors = parsed.error.flatten().fieldErrors;
    return {
      success: false,
      fieldErrors: {
        name: errors.name?.[0],
        description: errors.description?.[0],
      },
    };
  }

  const context = await getActiveBusinessContext();
  if (context.status === "unauthenticated") {
    return {
      success: false,
      message: "Your session has expired. Sign in again to update settings.",
    };
  }
  if (context.status === "no-business") {
    return {
      success: false,
      message: "Create or join a business workspace first.",
    };
  }
  if (context.status === "error") {
    console.error("[Settings] Workspace context failed.", {
      code: context.error.code,
    });
    return {
      success: false,
      message: "The active workspace could not be verified.",
    };
  }

  if (
    context.membership.role !== "owner" &&
    context.membership.role !== "admin"
  ) {
    return {
      success: false,
      message: "Only business owners and admins can edit workspace details.",
    };
  }

  const { data, error } = await context.supabase
    .from("businesses")
    .update({
      name: parsed.data.name,
      description: parsed.data.description,
    })
    .eq("id", context.businessId)
    .select("name, description")
    .maybeSingle();

  if (error) {
    if (error.code === "42501") {
      return {
        success: false,
        message:
          "Database permissions for updating business details are not up to date. Apply the latest Supabase migration and try again.",
      };
    }
    console.error("[Settings] Business update failed.", { code: error.code });
    return {
      success: false,
      message: "We couldn't save your business settings. Please try again.",
    };
  }

  if (!data) {
    return {
      success: false,
      message: "This business workspace could not be found.",
    };
  }

  revalidatePath("/dashboard", "layout");
  revalidatePath("/dashboard/settings");

  return {
    success: true,
    message: "Business settings saved.",
    business: {
      name: data.name,
      description: data.description,
    },
  };
}

export async function deleteBusinessWorkspaceAction(
  confirmationName: string,
): Promise<{ success: boolean; redirectTo?: string; message?: string }> {
  const parsed = deleteConfirmationSchema.safeParse({ confirmationName });
  if (!parsed.success) {
    return {
      success: false,
      message: "Type the exact workspace name to confirm deletion.",
    };
  }

  const context = await getActiveBusinessContext();
  if (context.status === "unauthenticated") {
    return {
      success: false,
      message: "Your session has expired. Sign in again to delete this workspace.",
    };
  }
  if (context.status === "no-business") {
    return {
      success: false,
      message: "You don't belong to an active business workspace.",
    };
  }
  if (context.status === "error") {
    console.error("[Settings] Workspace context failed during deletion.", {
      code: context.error.code,
    });
    return {
      success: false,
      message: "The active workspace could not be verified.",
    };
  }

  if (context.membership.role !== "owner") {
    return {
      success: false,
      message: "Only the business owner can delete this workspace.",
    };
  }

  const { data: business, error: businessError } = await context.supabase
    .from("businesses")
    .select("id, name")
    .eq("id", context.businessId)
    .maybeSingle();

  if (businessError) {
    console.error("[Settings] Business lookup failed before deletion.", {
      code: businessError.code,
    });
    return {
      success: false,
      message: "We couldn't verify this workspace before deletion.",
    };
  }

  if (!business) {
    return {
      success: false,
      message: "This workspace could not be found.",
    };
  }

  if (parsed.data.confirmationName !== business.name) {
    return {
      success: false,
      message: "The workspace name you typed does not match.",
    };
  }

  const { error: rpcError } = await context.supabase.rpc("delete_business", {
    p_business_id: context.businessId,
  });

  if (rpcError) {
    if (rpcError.code === "PGRST202") {
      const { error: fallbackError } = await context.supabase
        .from("businesses")
        .delete()
        .eq("id", context.businessId);

      if (fallbackError) {
        console.error("[Settings] Fallback business deletion failed.", {
          code: fallbackError.code,
        });
        return {
          success: false,
          message:
            "This workspace could not be deleted. Apply the latest Supabase migration and try again.",
        };
      }
    } else if (rpcError.code === "42501") {
      return {
        success: false,
        message: "Only the business owner can delete this workspace.",
      };
    } else {
      console.error("[Settings] Business deletion failed.", {
        code: rpcError.code,
      });
      return {
        success: false,
        message: "We couldn't delete this workspace. Please try again.",
      };
    }
  }

  const remainingMemberships = context.memberships.filter(
    (membership) => membership.business_id !== context.businessId,
  );
  const nextWorkspace = remainingMemberships[0];
  const cookieStore = await cookies();

  if (nextWorkspace) {
    cookieStore.set(ACTIVE_BUSINESS_COOKIE, nextWorkspace.business_id, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  } else {
    cookieStore.delete(ACTIVE_BUSINESS_COOKIE);
  }

  revalidatePath("/dashboard", "layout");
  return {
    success: true,
    redirectTo: nextWorkspace ? "/dashboard" : "/onboarding",
  };
}
