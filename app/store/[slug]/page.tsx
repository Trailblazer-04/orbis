import Link from "next/link";
import { PublicStorefront } from "@/components/ecommerce/public-storefront";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  shippingOptionSchema,
  type StorefrontProductItem,
  type StorefrontSettingsRecord,
} from "@/lib/validations/ecommerce";

export default async function PublicStorePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const admin = createAdminClient();

  const { data: settingsRow } = await admin
    .from("storefront_settings")
    .select("*")
    .eq("store_slug", slug.toLowerCase())
    .eq("is_published", true)
    .maybeSingle();

  if (!settingsRow) {
    return (
      <main
        style={{
          maxWidth: "640px",
          margin: "4rem auto",
          padding: "2rem",
          textAlign: "center",
        }}
      >
        <h1>Storefront unavailable</h1>
        <p style={{ color: "#64748b", marginTop: "0.75rem" }}>
          This online store is either unpublished or does not exist.
        </p>
        <Link
          className="customer-primary-button"
          href="/"
          style={{ display: "inline-block", marginTop: "1.25rem" }}
        >
          Back to Orbis
        </Link>
      </main>
    );
  }

  const [productsResult, listingsResult] = await Promise.all([
    admin
      .from("products")
      .select(
        "id, name, sku, category, description, selling_price, available_stock, is_active",
      )
      .eq("business_id", settingsRow.business_id)
      .eq("is_active", true)
      .order("name", { ascending: true }),
    admin
      .from("storefront_listings")
      .select("*")
      .eq("business_id", settingsRow.business_id),
  ]);

  const listingByProductId = new Map(
    (listingsResult.data ?? []).map((l) => [l.product_id, l]),
  );

  const products: StorefrontProductItem[] = (productsResult.data ?? [])
    .map((p) => {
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
    })
    .filter((item) => item.isListed)
    .sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured));

  const parsedShipping = shippingOptionSchema
    .array()
    .safeParse(settingsRow.shipping_options);

  const settings: StorefrontSettingsRecord = {
    businessId: settingsRow.business_id,
    storeSlug: settingsRow.store_slug,
    storeName: settingsRow.store_name,
    tagline: settingsRow.tagline,
    isPublished: settingsRow.is_published,
    supportEmail: settingsRow.support_email,
    freeShippingThreshold:
      settingsRow.free_shipping_threshold !== null
        ? Number(settingsRow.free_shipping_threshold)
        : null,
    shippingOptions:
      parsedShipping.success && parsedShipping.data.length > 0
        ? parsedShipping.data
        : [
            {
              id: "standard",
              label: "Standard Shipping",
              cost: 5,
              eta: "3-5 business days",
            },
          ],
  };

  return <PublicStorefront products={products} settings={settings} />;
}
