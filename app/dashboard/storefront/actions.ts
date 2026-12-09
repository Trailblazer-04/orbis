"use server";

import { revalidatePath } from "next/cache";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import {
  storefrontListingSchema,
  storefrontSettingsSchema,
} from "@/lib/validations/ecommerce";

export type StorefrontActionResult =
  | { success: true; message?: string }
  | { success: false; message: string };

async function getStorefrontManager() {
  const context = await getActiveBusinessContext("storefront");
  if (context.status === "unauthenticated") {
    return {
      ok: false as const,
      error: "Your session has expired. Sign in again to manage the storefront.",
    };
  }
  if (context.status === "no-business") {
    return {
      ok: false as const,
      error: "You need a business workspace to manage the storefront.",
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
      error: "Online Storefront is not enabled for this workspace.",
    };
  }
  if (
    context.membership.role !== "owner" &&
    context.membership.role !== "admin"
  ) {
    return {
      ok: false as const,
      error: "Only business owners and admins can configure the online storefront.",
    };
  }

  return {
    ok: true as const,
    supabase: context.supabase,
    businessId: context.businessId,
  };
}

function revalidateStorefrontPaths(slug?: string) {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/storefront");
  if (slug) {
    revalidatePath(`/store/${slug}`);
  }
}

export async function saveStorefrontSettingsAction(
  formData: FormData,
): Promise<StorefrontActionResult> {
  let rawShippingOptions: unknown = [];
  try {
    rawShippingOptions = JSON.parse(
      String(formData.get("shippingOptions") ?? "[]"),
    );
  } catch {
    return { success: false, message: "Invalid shipping options." };
  }

  const parsed = storefrontSettingsSchema.safeParse({
    storeSlug: formData.get("storeSlug"),
    storeName: formData.get("storeName"),
    tagline: formData.get("tagline") ?? "",
    isPublished: formData.get("isPublished") === "true",
    supportEmail: formData.get("supportEmail") ?? "",
    freeShippingThreshold: formData.get("freeShippingThreshold") ?? "",
    shippingOptions: rawShippingOptions,
  });

  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ?? "Enter valid storefront settings.",
    };
  }

  const manager = await getStorefrontManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { error } = await manager.supabase.from("storefront_settings").upsert(
    {
      business_id: manager.businessId,
      store_slug: parsed.data.storeSlug,
      store_name: parsed.data.storeName,
      tagline: parsed.data.tagline,
      is_published: parsed.data.isPublished,
      support_email: parsed.data.supportEmail,
      free_shipping_threshold: parsed.data.freeShippingThreshold,
      shipping_options: parsed.data.shippingOptions,
    },
    { onConflict: "business_id" },
  );

  if (error) {
    return {
      success: false,
      message:
        error.code === "23505"
          ? "That store URL slug is already taken. Choose another slug."
          : error.message ?? "Could not save storefront settings.",
    };
  }

  revalidateStorefrontPaths(parsed.data.storeSlug);
  return { success: true, message: "Storefront settings saved." };
}

export async function saveStorefrontListingAction(
  formData: FormData,
): Promise<StorefrontActionResult> {
  const parsed = storefrontListingSchema.safeParse({
    productId: formData.get("productId"),
    isListed: formData.get("isListed") === "true",
    isFeatured: formData.get("isFeatured") === "true",
    imageUrl: formData.get("imageUrl") ?? "",
    storeDescription: formData.get("storeDescription") ?? "",
  });

  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Enter valid listing details.",
    };
  }

  const manager = await getStorefrontManager();
  if (!manager.ok) {
    return { success: false, message: manager.error };
  }

  const { error } = await manager.supabase.from("storefront_listings").upsert(
    {
      business_id: manager.businessId,
      product_id: parsed.data.productId,
      is_listed: parsed.data.isListed,
      is_featured: parsed.data.isFeatured,
      image_url: parsed.data.imageUrl,
      store_description: parsed.data.storeDescription,
    },
    { onConflict: "business_id,product_id" },
  );

  if (error) {
    return {
      success: false,
      message: error.message ?? "Could not update product listing.",
    };
  }

  revalidateStorefrontPaths();
  return { success: true, message: "Product listing updated." };
}
