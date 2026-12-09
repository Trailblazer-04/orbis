"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  productIdSchema,
  productSchema,
  type ProductActionResult,
  type ProductInput,
} from "@/lib/validations/product";

async function getProductManager() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      error: "Your session has expired. Sign in again to manage products.",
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
    return { error: "You need a business workspace to manage products." } as const;
  }
  if (membership.role !== "owner" && membership.role !== "admin") {
    return {
      error: "Only business owners and admins can manage products.",
    } as const;
  }

  return { supabase, businessId: membership.business_id } as const;
}

function parseProduct(formData: FormData) {
  return productSchema.safeParse({
    name: formData.get("name"),
    sku: formData.get("sku"),
    description: formData.get("description") ?? "",
    category: formData.get("category"),
    sellingPrice: formData.get("sellingPrice"),
    costPrice: formData.get("costPrice"),
    availableStock: formData.get("availableStock"),
    lowStockThreshold: formData.get("lowStockThreshold"),
    isActive: formData.get("isActive") === "on",
  });
}

function getFieldErrors(error: z.ZodError) {
  const fieldErrors: NonNullable<
    Extract<ProductActionResult, { success: false }>["fieldErrors"]
  > = {};

  for (const issue of error.issues) {
    switch (issue.path[0]) {
      case "name":
        fieldErrors.name ??= issue.message;
        break;
      case "sku":
        fieldErrors.sku ??= issue.message;
        break;
      case "description":
        fieldErrors.description ??= issue.message;
        break;
      case "category":
        fieldErrors.category ??= issue.message;
        break;
      case "sellingPrice":
        fieldErrors.sellingPrice ??= issue.message;
        break;
      case "costPrice":
        fieldErrors.costPrice ??= issue.message;
        break;
      case "availableStock":
        fieldErrors.availableStock ??= issue.message;
        break;
      case "lowStockThreshold":
        fieldErrors.lowStockThreshold ??= issue.message;
        break;
    }
  }

  return fieldErrors;
}

function getDatabaseErrorMessage(error: { code?: string; message: string }) {
  if (error.code === "23505") {
    return "That SKU is already in use for a product in this business.";
  }

  return error.message;
}

function productValues(input: ProductInput) {
  return {
    name: input.name,
    sku: input.sku,
    description: input.description,
    category: input.category,
    selling_price: input.sellingPrice,
    cost_price: input.costPrice,
    available_stock: input.availableStock,
    low_stock_threshold: input.lowStockThreshold,
    is_active: input.isActive,
  };
}

export async function createProduct(
  formData: FormData,
): Promise<ProductActionResult> {
  const parsed = parseProduct(formData);
  if (!parsed.success) {
    return { success: false, fieldErrors: getFieldErrors(parsed.error) };
  }

  const manager = await getProductManager();
  if ("error" in manager) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase
    .from("products")
    .insert({
      business_id: manager.businessId,
      ...productValues(parsed.data),
    })
    .select("*")
    .single();

  if (error) {
    return { success: false, message: getDatabaseErrorMessage(error) };
  }

  revalidatePath("/dashboard/products");
  revalidatePath("/dashboard/inventory");
  return { success: true, product: data };
}

export async function updateProduct(
  productId: string,
  formData: FormData,
): Promise<ProductActionResult> {
  const idResult = productIdSchema.safeParse(productId);
  if (!idResult.success) {
    return { success: false, message: "Invalid product." };
  }

  const parsed = parseProduct(formData);
  if (!parsed.success) {
    return { success: false, fieldErrors: getFieldErrors(parsed.error) };
  }

  const manager = await getProductManager();
  if ("error" in manager) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase
    .from("products")
    .update(productValues(parsed.data))
    .eq("id", idResult.data)
    .eq("business_id", manager.businessId)
    .select("*")
    .maybeSingle();

  if (error) {
    return { success: false, message: getDatabaseErrorMessage(error) };
  }
  if (!data) {
    return {
      success: false,
      message: "This product could not be found in your business.",
    };
  }

  revalidatePath("/dashboard/products");
  revalidatePath("/dashboard/inventory");
  return { success: true, product: data };
}

export async function deleteProduct(
  productId: string,
): Promise<ProductActionResult> {
  const idResult = productIdSchema.safeParse(productId);
  if (!idResult.success) {
    return { success: false, message: "Invalid product." };
  }

  const manager = await getProductManager();
  if ("error" in manager) {
    return { success: false, message: manager.error };
  }

  const { data, error } = await manager.supabase
    .from("products")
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
      message: "This product could not be found in your business.",
    };
  }

  revalidatePath("/dashboard/products");
  revalidatePath("/dashboard/inventory");
  return { success: true };
}
