import { redirect } from "next/navigation";
import { StorefrontManagement } from "@/components/ecommerce/storefront-management";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import {
  shippingOptionSchema,
  type StorefrontProductItem,
  type StorefrontSettingsRecord,
} from "@/lib/validations/ecommerce";

function slugifyName(name: string, businessId: string) {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  const suffix = businessId.slice(0, 6);
  return base && base.length >= 3 ? `${base}-${suffix}` : `store-${suffix}`;
}

export default async function StorefrontPage() {
  const context = await getActiveBusinessContext("storefront");
  if (context.status === "unauthenticated") {
    redirect("/login");
  }
  if (context.status === "no-business") {
    redirect("/onboarding");
  }
  if (context.status === "module-disabled") {
    redirect("/dashboard");
  }
  if (context.status === "error") {
    throw context.error;
  }

  const [
    businessResult,
    settingsResult,
    listingsResult,
    productsResult,
    onlineOrdersResult,
  ] = await Promise.all([
    context.supabase
      .from("businesses")
      .select("name, description")
      .eq("id", context.businessId)
      .maybeSingle(),
    context.supabase
      .from("storefront_settings")
      .select("*")
      .eq("business_id", context.businessId)
      .maybeSingle(),
      context.supabase
        .from("storefront_listings")
        .select("*")
        .eq("business_id", context.businessId),
      context.supabase
        .from("products")
        .select(
          "id, name, sku, category, description, selling_price, available_stock, is_active",
        )
        .eq("business_id", context.businessId)
        .order("name", { ascending: true }),
      context.supabase
        .from("orders")
        .select(
          "id, order_number, customer_name, total_amount, payment_status, status, order_date",
        )
        .eq("business_id", context.businessId)
        .not("checkout_idempotency_key", "is", null)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

  const loadError =
    settingsResult.error?.message ??
    listingsResult.error?.message ??
    productsResult.error?.message ??
    onlineOrdersResult.error?.message ??
    null;

  const defaultShipping = [
    {
      id: "standard",
      label: "Standard Shipping",
      cost: 5,
      eta: "3-5 business days",
    },
    {
      id: "express",
      label: "Express Shipping",
      cost: 15,
      eta: "1-2 business days",
    },
  ];

  const parsedShipping = shippingOptionSchema
    .array()
    .safeParse(settingsResult.data?.shipping_options);

  const settings: StorefrontSettingsRecord = settingsResult.data
    ? {
        businessId: settingsResult.data.business_id,
        storeSlug: settingsResult.data.store_slug,
        storeName: settingsResult.data.store_name,
        tagline: settingsResult.data.tagline,
        isPublished: settingsResult.data.is_published,
        supportEmail: settingsResult.data.support_email,
        freeShippingThreshold:
          settingsResult.data.free_shipping_threshold !== null
            ? Number(settingsResult.data.free_shipping_threshold)
            : null,
        shippingOptions:
          parsedShipping.success && parsedShipping.data.length > 0
            ? parsedShipping.data
            : defaultShipping,
      }
    : {
        businessId: context.businessId,
        storeSlug: slugifyName(
          businessResult.data?.name ?? "store",
          context.businessId,
        ),
        storeName: businessResult.data?.name ?? "Online Store",
        tagline: businessResult.data?.description ?? null,
        isPublished: false,
        supportEmail: null,
        freeShippingThreshold: null,
        shippingOptions: defaultShipping,
      };

  const listingByProductId = new Map(
    (listingsResult.data ?? []).map((l) => [l.product_id, l]),
  );

  const listings: StorefrontProductItem[] = (productsResult.data ?? []).map(
    (p) => {
      const override = listingByProductId.get(p.id);
      return {
        productId: p.id,
        name: p.name,
        sku: p.sku,
        category: p.category,
        sellingPrice: Number(p.selling_price),
        availableStock: p.available_stock,
        isActive: p.is_active,
        isListed: override ? override.is_listed : true,
        isFeatured: override ? override.is_featured : false,
        imageUrl: override?.image_url ?? null,
        storeDescription: override?.store_description ?? p.description ?? null,
      };
    },
  );

  return (
    <StorefrontManagement
      canManage={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      hasSavedSettings={Boolean(settingsResult.data)}
      listings={listings}
      loadError={loadError}
      onlineOrders={(onlineOrdersResult.data ?? []).map((o) => ({
        id: o.id,
        orderNumber: o.order_number,
        customerName: o.customer_name,
        totalAmount: Number(o.total_amount),
        paymentStatus: o.payment_status,
        status: o.status,
        orderDate: o.order_date,
      }))}
      settings={settings}
    />
  );
}
