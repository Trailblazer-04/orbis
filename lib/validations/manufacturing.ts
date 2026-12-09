import { z } from "zod";
import type { Database } from "@/types/database";

export type BillOfMaterials =
  Database["public"]["Tables"]["bill_of_materials"]["Row"];
export type BomItem = Database["public"]["Tables"]["bom_items"]["Row"];
export type ProductionOrder =
  Database["public"]["Tables"]["production_orders"]["Row"];
export type ProductionOrderMaterial =
  Database["public"]["Tables"]["production_order_materials"]["Row"];
export type ProductionStatus =
  Database["public"]["Enums"]["production_status"];

export const bomSchema = z.object({
  productId: z.string().uuid("Choose a finished product."),
  notes: z
    .string()
    .trim()
    .max(1000, "Notes must be 1000 characters or fewer.")
    .transform((value) => value || null),
  items: z
    .array(
      z.object({
        materialId: z.string().uuid("Choose a raw material."),
        quantityPerUnit: z.number().int().min(1, "Quantity must be at least 1."),
        unitLabel: z
          .string()
          .trim()
          .min(1, "Enter a unit label.")
          .max(24, "Unit label must be 24 characters or fewer."),
      }),
    )
    .min(1, "Add at least one raw material to the BOM.")
    .max(50, "A BOM can have at most 50 materials."),
});

export const productionOrderIdSchema = z.string().uuid("Invalid production order.");

export const productionOrderSchema = z.object({
  productId: z.string().uuid("Choose a product to manufacture."),
  quantityToProduce: z
    .string()
    .trim()
    .regex(/^\d{1,7}$/, "Enter a valid quantity.")
    .transform(Number)
    .refine(
      (value) => Number.isInteger(value) && value >= 1 && value <= 1_000_000,
      "Quantity must be between 1 and 1,000,000.",
    ),
  deadline: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid deadline."),
  assignedTo: z
    .string()
    .trim()
    .transform((value) => value || null)
    .pipe(z.string().uuid("Choose a valid team member.").nullable()),
  notes: z
    .string()
    .trim()
    .max(1000, "Notes must be 1000 characters or fewer.")
    .transform((value) => value || null),
});

export const productionStatusSchema = z.enum([
  "planned",
  "in_progress",
  "completed",
  "cancelled",
]);

export const manufacturingOverviewMetricsSchema = z.object({
  totalProducts: z.number().int().nonnegative(),
  rawMaterialCount: z.number().int().nonnegative(),
  finishedGoodCount: z.number().int().nonnegative(),
  plannedOrders: z.number().int().nonnegative(),
  activeOrders: z.number().int().nonnegative(),
  completedOrders: z.number().int().nonnegative(),
  overdueOrders: z.number().int().nonnegative(),
  totalUnitsProduced: z.number().int().nonnegative(),
  materialShortages: z.array(
    z.object({
      id: z.string().uuid(),
      name: z.string(),
      sku: z.string(),
      availableStock: z.number().int().nonnegative(),
      lowStockThreshold: z.number().int().nonnegative(),
    }),
  ),
  activeProductionList: z.array(
    z.object({
      id: z.string().uuid(),
      orderNumber: z.string(),
      productName: z.string(),
      quantityToProduce: z.number().int().positive(),
      deadline: z.string(),
      status: productionStatusSchema,
    }),
  ),
});

export type ManufacturingOverviewMetrics = z.infer<
  typeof manufacturingOverviewMetricsSchema
>;

export const qcDecisionSchema = z.enum(["passed", "rework", "rejected"]);
export type QcDecision = z.infer<typeof qcDecisionSchema>;

export const qcStatusSchema = z.enum([
  "not_applicable",
  "pending_inspection",
  "passed",
  "rework_required",
  "rejected",
]);
export type QcStatus = z.infer<typeof qcStatusSchema>;

export const qualityInspectionSchema = z.object({
  productionOrderId: z.string().uuid("Choose a valid production order."),
  acceptedQuantity: z
    .string()
    .trim()
    .regex(/^\d{1,7}$/, "Enter a valid accepted quantity.")
    .transform(Number)
    .refine(
      (value) => Number.isInteger(value) && value >= 0 && value <= 1_000_000,
      "Accepted quantity must be between 0 and 1,000,000.",
    ),
  rejectedQuantity: z
    .string()
    .trim()
    .regex(/^\d{1,7}$/, "Enter a valid rejected quantity.")
    .transform(Number)
    .refine(
      (value) => Number.isInteger(value) && value >= 0 && value <= 1_000_000,
      "Rejected quantity must be between 0 and 1,000,000.",
    ),
  decision: qcDecisionSchema,
  defectNotes: z
    .string()
    .trim()
    .max(1000, "Defect notes must be 1000 characters or fewer.")
    .transform((value) => value || null),
});

export interface QualityInspectionRecord {
  id: string;
  businessId: string;
  productionOrderId: string;
  orderNumber: string;
  productId: string;
  productName: string;
  productSku: string;
  inspectedQuantity: number;
  acceptedQuantity: number;
  rejectedQuantity: number;
  decision: QcDecision;
  defectNotes: string | null;
  stockReleased: boolean;
  inspectedBy: string | null;
  inspectorName: string | null;
  inspectedAt: string;
  createdAt: string;
}

export const supplierSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Supplier name must be at least 2 characters.")
    .max(120, "Supplier name must be 120 characters or fewer."),
  contactName: z
    .string()
    .trim()
    .max(120, "Contact name must be 120 characters or fewer.")
    .transform((value) => value || null),
  email: z
    .string()
    .trim()
    .max(160, "Email must be 160 characters or fewer.")
    .transform((value) => value || null)
    .refine(
      (value) => value === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
      "Enter a valid email address.",
    ),
  phone: z
    .string()
    .trim()
    .max(40, "Phone must be 40 characters or fewer.")
    .transform((value) => value || null),
  notes: z
    .string()
    .trim()
    .max(1000, "Notes must be 1000 characters or fewer.")
    .transform((value) => value || null),
});

export interface SupplierRecord {
  id: string;
  businessId: string;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export const purchaseOrderStatusSchema = z.enum([
  "draft",
  "ordered",
  "received",
  "cancelled",
]);
export type PurchaseOrderStatus = z.infer<typeof purchaseOrderStatusSchema>;

export const purchaseOrderItemInputSchema = z.object({
  productId: z.string().uuid("Choose a raw material."),
  quantity: z
    .string()
    .trim()
    .regex(/^\d{1,7}$/, "Enter a valid quantity.")
    .transform(Number)
    .refine(
      (value) => Number.isInteger(value) && value >= 1 && value <= 1_000_000,
      "Quantity must be between 1 and 1,000,000.",
    ),
  unitCost: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "Enter a valid unit cost.")
    .transform(Number)
    .refine((value) => Number.isFinite(value) && value >= 0, "Unit cost cannot be negative."),
});

export const createPurchaseOrderSchema = z.object({
  supplierId: z.string().uuid("Choose a supplier."),
  expectedDelivery: z
    .string()
    .trim()
    .transform((value) => value || null)
    .refine(
      (value) => value === null || /^\d{4}-\d{2}-\d{2}$/.test(value),
      "Choose a valid expected delivery date.",
    ),
  notes: z
    .string()
    .trim()
    .max(1000, "Notes must be 1000 characters or fewer.")
    .transform((value) => value || null),
  items: z.array(purchaseOrderItemInputSchema).min(1, "Add at least one item."),
});

export interface PurchaseOrderItemRecord {
  id: string;
  purchaseOrderId: string;
  productId: string;
  productName: string;
  productSku: string;
  quantity: number;
  unitCost: number;
  lineTotal: number;
}

export interface PurchaseOrderRecord {
  id: string;
  businessId: string;
  poNumber: string;
  supplierId: string;
  supplierName: string;
  status: PurchaseOrderStatus;
  expectedDelivery: string | null;
  totalAmount: number;
  notes: string | null;
  orderedAt: string | null;
  receivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  items: PurchaseOrderItemRecord[];
}

export const machineStatusSchema = z.enum([
  "available",
  "in_use",
  "maintenance",
  "offline",
]);
export type MachineStatus = z.infer<typeof machineStatusSchema>;

export const machineSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Machine name must be at least 2 characters.")
    .max(120, "Machine name must be 120 characters or fewer."),
  code: z
    .string()
    .trim()
    .min(1, "Machine code is required.")
    .max(40, "Machine code must be 40 characters or fewer."),
  workCenter: z
    .string()
    .trim()
    .max(80, "Work center must be 80 characters or fewer.")
    .transform((value) => value || null),
  status: machineStatusSchema,
  hourlyOperatingCost: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "Enter a valid hourly operating cost.")
    .transform(Number)
    .refine((value) => Number.isFinite(value) && value >= 0, "Cost cannot be negative."),
  notes: z
    .string()
    .trim()
    .max(1000, "Notes must be 1000 characters or fewer.")
    .transform((value) => value || null),
});

export interface MachineRecord {
  id: string;
  businessId: string;
  name: string;
  code: string;
  workCenter: string | null;
  status: MachineStatus;
  hourlyOperatingCost: number;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export const productionWorkerSchema = z.object({
  userId: z
    .string()
    .trim()
    .transform((value) => value || null)
    .pipe(z.string().uuid("Choose a valid team member.").nullable()),
  fullName: z
    .string()
    .trim()
    .min(2, "Worker name must be at least 2 characters.")
    .max(120, "Worker name must be 120 characters or fewer."),
  roleTitle: z
    .string()
    .trim()
    .min(2, "Role title must be at least 2 characters.")
    .max(80, "Role title must be 80 characters or fewer."),
  shift: z
    .string()
    .trim()
    .min(2, "Shift is required.")
    .max(40, "Shift must be 40 characters or fewer."),
  hourlyRate: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "Enter a valid hourly rate.")
    .transform(Number)
    .refine((value) => Number.isFinite(value) && value >= 0, "Rate cannot be negative."),
  isActive: z.boolean(),
  responsibilities: z
    .string()
    .trim()
    .max(1000, "Responsibilities must be 1000 characters or fewer.")
    .transform((value) => value || null),
});

export interface ProductionWorkerRecord {
  id: string;
  businessId: string;
  userId: string | null;
  fullName: string;
  roleTitle: string;
  shift: string;
  hourlyRate: number;
  isActive: boolean;
  responsibilities: string | null;
  createdAt: string;
  updatedAt: string;
}

export const assignProductionResourcesSchema = z.object({
  orderId: z.string().uuid("Choose a valid production order."),
  machineId: z
    .string()
    .trim()
    .transform((value) => value || null)
    .pipe(z.string().uuid("Choose a valid machine.").nullable()),
  workerId: z
    .string()
    .trim()
    .transform((value) => value || null)
    .pipe(z.string().uuid("Choose a valid worker.").nullable()),
  scheduledDate: z
    .string()
    .trim()
    .transform((value) => value || null)
    .refine(
      (value) => value === null || /^\d{4}-\d{2}-\d{2}$/.test(value),
      "Choose a valid scheduled date.",
    ),
});

export const productionCostTypeSchema = z.enum([
  "labor",
  "machine",
  "overhead",
  "other",
]);
export type ProductionCostType = z.infer<typeof productionCostTypeSchema>;

export const productionCostEntrySchema = z.object({
  productionOrderId: z.string().uuid("Choose a production order."),
  costType: productionCostTypeSchema,
  description: z
    .string()
    .trim()
    .min(2, "Description must be at least 2 characters.")
    .max(160, "Description must be 160 characters or fewer."),
  hours: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "Enter valid hours.")
    .transform(Number)
    .refine((value) => Number.isFinite(value) && value >= 0, "Hours cannot be negative."),
  rate: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "Enter a valid rate.")
    .transform(Number)
    .refine((value) => Number.isFinite(value) && value >= 0, "Rate cannot be negative."),
  amount: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "Enter a valid amount.")
    .transform(Number)
    .refine((value) => Number.isFinite(value) && value >= 0, "Amount cannot be negative."),
  workerId: z
    .string()
    .trim()
    .transform((value) => value || null)
    .pipe(z.string().uuid("Choose a valid worker.").nullable()),
  machineId: z
    .string()
    .trim()
    .transform((value) => value || null)
    .pipe(z.string().uuid("Choose a valid machine.").nullable()),
  incurredAt: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid date."),
});

export interface ProductionCostEntryRecord {
  id: string;
  businessId: string;
  productionOrderId: string;
  costType: ProductionCostType;
  description: string;
  hours: number;
  rate: number;
  amount: number;
  workerId: string | null;
  machineId: string | null;
  incurredAt: string;
  createdAt: string;
}
