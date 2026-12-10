import type { SupabaseClient } from "@supabase/supabase-js";
import type { DashboardOverviewMetrics } from "@/lib/validations/dashboard-overview";
import type { Database } from "@/types/database";

export type StockAlertProductInput = {
  id: string;
  name: string;
  sku: string;
  available_stock: number;
  low_stock_threshold: number;
  cost_price?: number;
};

export type InventoryAlertSummary = {
  lowStockCount: number;
  outOfStockCount: number;
  totalStockUnits: number;
  inventoryValueAtCost: number;
  alertProducts: DashboardOverviewMetrics["lowStockProducts"];
};

export function isLowStockProduct(product: {
  available_stock: number;
  low_stock_threshold: number;
}) {
  return (
    product.available_stock > 0 &&
    product.available_stock <= product.low_stock_threshold
  );
}

export function classifyInventoryProducts<T extends StockAlertProductInput>(
  products: readonly T[],
) {
  const outOfStockProducts = products
    .filter((product) => product.available_stock === 0)
    .sort((a, b) => a.name.localeCompare(b.name));

  const lowStockProducts = products
    .filter(isLowStockProduct)
    .sort(
      (a, b) =>
        a.available_stock - b.available_stock || a.name.localeCompare(b.name),
    );

  const combinedAlerts = [...outOfStockProducts, ...lowStockProducts];
  const totalStockUnits = products.reduce(
    (sum, product) => sum + product.available_stock,
    0,
  );
  const inventoryValueAtCost = products.reduce(
    (sum, product) => sum + product.available_stock * (product.cost_price ?? 0),
    0,
  );

  return {
    outOfStockProducts,
    lowStockProducts,
    combinedAlerts,
    lowStockCount: lowStockProducts.length,
    outOfStockCount: outOfStockProducts.length,
    totalStockUnits,
    inventoryValueAtCost,
  };
}

export async function fetchInventoryStockAlerts(
  supabase: SupabaseClient<Database>,
  businessId: string,
): Promise<InventoryAlertSummary | null> {
  const { data, error } = await supabase
    .from("products")
    .select("id, name, sku, available_stock, low_stock_threshold, cost_price")
    .eq("business_id", businessId)
    .order("name", { ascending: true });

  if (error || !data) {
    return null;
  }

  const classified = classifyInventoryProducts(data);

  return {
    lowStockCount: classified.lowStockCount,
    outOfStockCount: classified.outOfStockCount,
    totalStockUnits: classified.totalStockUnits,
    inventoryValueAtCost: classified.inventoryValueAtCost,
    alertProducts: classified.combinedAlerts.slice(0, 8).map((product) => ({
      id: product.id,
      name: product.name,
      sku: product.sku,
      availableStock: product.available_stock,
      lowStockThreshold: product.low_stock_threshold,
      status: product.available_stock === 0 ? "out_of_stock" : "low_stock",
    })),
  };
}
