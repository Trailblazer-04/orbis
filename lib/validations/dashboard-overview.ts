import { z } from "zod";
import type { Database } from "@/types/database";

export const dashboardOverviewMetricsSchema = z.object({
  totalCustomers: z.number().int().nonnegative(),
  totalProducts: z.number().int().nonnegative(),
  totalOrders: z.number().int().nonnegative(),
  totalRevenue: z.number().nonnegative(),
  currentMonthRevenue: z.number().nonnegative(),
  currentMonthCollectedRevenue: z.number().nonnegative(),
  currentMonthOrders: z.number().int().nonnegative(),
  totalStockUnits: z.number().int().nonnegative(),
  inventoryValueAtCost: z.number().nonnegative(),
  lowStockCount: z.number().int().nonnegative(),
  outOfStockCount: z.number().int().nonnegative(),
  lowStockProducts: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      sku: z.string(),
      availableStock: z.number().int().nonnegative(),
      lowStockThreshold: z.number().int().nonnegative(),
      status: z.enum(["low_stock", "out_of_stock"]),
    }),
  ),
  salesTrend: z.array(
    z.object({
      month: z.string().regex(/^\d{4}-\d{2}$/),
      revenue: z.number().nonnegative(),
      orderCount: z.number().int().nonnegative(),
    }),
  ),
  asOfDate: z.string(),
  currency: z.string().length(3),
});

export type DashboardOverviewMetrics = z.infer<
  typeof dashboardOverviewMetricsSchema
>;

export type DashboardRecentOrder = Pick<
  Database["public"]["Tables"]["orders"]["Row"],
  | "id"
  | "order_number"
  | "customer_name"
  | "order_date"
  | "created_at"
  | "status"
  | "payment_status"
  | "total_amount"
>;

export type DashboardOrderItem = Pick<
  Database["public"]["Tables"]["order_items"]["Row"],
  "order_id" | "product_name" | "quantity"
>;

export type DashboardRecentCustomer = Pick<
  Database["public"]["Tables"]["customers"]["Row"],
  "id" | "name" | "email" | "created_at" | "total_orders"
>;

export type DashboardRecentMovement = Pick<
  Database["public"]["Tables"]["inventory_movements"]["Row"],
  | "id"
  | "product_name"
  | "movement_type"
  | "change_quantity"
  | "created_at"
  | "reason"
>;
