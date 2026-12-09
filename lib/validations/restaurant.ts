import { z } from "zod";

export const kitchenTicketStatusSchema = z.enum([
  "queued",
  "preparing",
  "ready",
  "served",
  "cancelled",
]);
export type KitchenTicketStatus = z.infer<typeof kitchenTicketStatusSchema>;

export const kitchenTicketPrioritySchema = z.enum([
  "normal",
  "high",
  "rush",
]);
export type KitchenTicketPriority = z.infer<typeof kitchenTicketPrioritySchema>;

export const updateKitchenTicketSchema = z.object({
  ticketId: z.string().uuid("Choose a valid kitchen ticket."),
  priority: kitchenTicketPrioritySchema,
  station: z
    .string()
    .trim()
    .max(60, "Station must be 60 characters or fewer.")
    .transform((value) => value || null),
  tableOrChannel: z
    .string()
    .trim()
    .max(60, "Table or channel must be 60 characters or fewer.")
    .transform((value) => value || null),
  targetPrepMinutes: z
    .string()
    .trim()
    .regex(/^\d{1,3}$/, "Enter valid prep minutes.")
    .transform(Number)
    .refine(
      (value) => Number.isInteger(value) && value >= 1 && value <= 240,
      "Target prep time must be between 1 and 240 minutes.",
    ),
  assignedCook: z
    .string()
    .trim()
    .max(80, "Cook name must be 80 characters or fewer.")
    .transform((value) => value || null),
  kitchenNotes: z
    .string()
    .trim()
    .max(1000, "Kitchen notes must be 1000 characters or fewer.")
    .transform((value) => value || null),
});

export interface KitchenTicketItem {
  id: string;
  productId: string;
  productName: string;
  productSku: string;
  quantity: number;
  isLowStock: boolean;
  availableStock: number;
}

export interface KitchenTicketRecord {
  id: string;
  businessId: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  orderStatus: string;
  paymentStatus: string;
  totalAmount: number;
  status: KitchenTicketStatus;
  priority: KitchenTicketPriority;
  station: string | null;
  tableOrChannel: string | null;
  targetPrepMinutes: number;
  assignedCook: string | null;
  kitchenNotes: string | null;
  queuedAt: string;
  prepStartedAt: string | null;
  readyAt: string | null;
  servedAt: string | null;
  items: KitchenTicketItem[];
}

export const diningTableStatusSchema = z.enum([
  "available",
  "occupied",
  "reserved",
  "cleaning",
]);
export type DiningTableStatus = z.infer<typeof diningTableStatusSchema>;

export const diningTableSchema = z.object({
  tableNumber: z
    .string()
    .trim()
    .min(1, "Table number is required.")
    .max(30, "Table number must be 30 characters or fewer."),
  section: z
    .string()
    .trim()
    .min(1, "Section is required.")
    .max(50, "Section must be 50 characters or fewer."),
  capacity: z
    .string()
    .trim()
    .regex(/^\d{1,2}$/, "Enter a valid seating capacity.")
    .transform(Number)
    .refine(
      (value) => Number.isInteger(value) && value >= 1 && value <= 40,
      "Capacity must be between 1 and 40 seats.",
    ),
  status: diningTableStatusSchema,
  notes: z
    .string()
    .trim()
    .max(500, "Notes must be 500 characters or fewer.")
    .transform((value) => value || null),
});

export interface DiningTableRecord {
  id: string;
  businessId: string;
  tableNumber: string;
  section: string;
  capacity: number;
  status: DiningTableStatus;
  currentOrderId: string | null;
  currentOrderNumber: string | null;
  notes: string | null;
}

export const reservationStatusSchema = z.enum([
  "pending",
  "confirmed",
  "seated",
  "completed",
  "cancelled",
  "no_show",
]);
export type ReservationStatus = z.infer<typeof reservationStatusSchema>;

export const tableReservationSchema = z.object({
  tableId: z
    .string()
    .trim()
    .transform((value) => value || null)
    .pipe(z.string().uuid("Choose a valid dining table.").nullable()),
  customerId: z
    .string()
    .trim()
    .transform((value) => value || null)
    .pipe(z.string().uuid("Choose a valid customer.").nullable()),
  guestName: z
    .string()
    .trim()
    .min(2, "Guest name must be at least 2 characters.")
    .max(120, "Guest name must be 120 characters or fewer."),
  guestPhone: z
    .string()
    .trim()
    .max(40, "Phone must be 40 characters or fewer.")
    .transform((value) => value || null),
  partySize: z
    .string()
    .trim()
    .regex(/^\d{1,2}$/, "Enter a valid party size.")
    .transform(Number)
    .refine(
      (value) => Number.isInteger(value) && value >= 1 && value <= 40,
      "Party size must be between 1 and 40 guests.",
    ),
  reservationDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid reservation date."),
  startTime: z
    .string()
    .trim()
    .regex(/^\d{2}:\d{2}(:\d{2})?$/, "Choose a valid reservation time."),
  durationMinutes: z
    .string()
    .trim()
    .regex(/^\d{2,3}$/, "Enter valid duration minutes.")
    .transform(Number)
    .refine(
      (value) => Number.isInteger(value) && value >= 15 && value <= 360,
      "Duration must be between 15 and 360 minutes.",
    ),
  isWalkIn: z.boolean(),
  orderId: z
    .string()
    .trim()
    .transform((value) => value || null)
    .pipe(z.string().uuid("Choose a valid order.").nullable()),
  notes: z
    .string()
    .trim()
    .max(1000, "Notes must be 1000 characters or fewer.")
    .transform((value) => value || null),
});

export interface TableReservationRecord {
  id: string;
  businessId: string;
  tableId: string | null;
  tableNumber: string | null;
  customerId: string | null;
  guestName: string;
  guestPhone: string | null;
  partySize: number;
  reservationDate: string;
  startTime: string;
  durationMinutes: number;
  status: ReservationStatus;
  isWalkIn: boolean;
  orderId: string | null;
  orderNumber: string | null;
  notes: string | null;
  seatedAt: string | null;
  completedAt: string | null;
}

export const restaurantServiceTypeSchema = z.enum([
  "dine_in",
  "takeaway",
  "delivery",
]);
export type RestaurantServiceType = z.infer<typeof restaurantServiceTypeSchema>;

export const restaurantServiceConfigSchema = z.object({
  serviceType: restaurantServiceTypeSchema,
  isEnabled: z.boolean(),
  defaultPrepMinutes: z
    .string()
    .trim()
    .regex(/^\d{1,3}$/, "Enter valid prep minutes.")
    .transform(Number)
    .refine(
      (value) => Number.isInteger(value) && value >= 1 && value <= 240,
      "Default prep time must be between 1 and 240 minutes.",
    ),
  serviceFee: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "Enter a valid fee amount.")
    .transform(Number)
    .refine((value) => Number.isFinite(value) && value >= 0, "Fee cannot be negative."),
  notes: z
    .string()
    .trim()
    .max(500, "Notes must be 500 characters or fewer.")
    .transform((value) => value || null),
});

export const assignOrderServiceSchema = z.object({
  orderId: z.string().uuid("Choose a valid order."),
  serviceType: restaurantServiceTypeSchema,
  deliveryAddress: z
    .string()
    .trim()
    .max(300, "Delivery address must be 300 characters or fewer.")
    .transform((value) => value || null),
  serviceFee: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "Enter a valid service fee.")
    .transform(Number)
    .refine((value) => Number.isFinite(value) && value >= 0, "Fee cannot be negative."),
});

export interface RestaurantServiceConfigRecord {
  serviceType: RestaurantServiceType;
  isEnabled: boolean;
  defaultPrepMinutes: number;
  serviceFee: number;
  notes: string | null;
}

export interface ServiceChannelOrderRecord {
  id: string;
  orderNumber: string;
  customerName: string;
  serviceType: RestaurantServiceType;
  deliveryAddress: string | null;
  serviceFee: number;
  totalAmount: number;
  amountPaid: number;
  status: string;
  paymentStatus: string;
  orderDate: string;
  tableNumber: string | null;
  kitchenStatus: string | null;
}
