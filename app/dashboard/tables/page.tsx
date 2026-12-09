import { redirect } from "next/navigation";
import { TableManagement } from "@/components/restaurant/table-management";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import type {
  DiningTableRecord,
  TableReservationRecord,
} from "@/lib/validations/restaurant";

export default async function TablesPage() {
  const context = await getActiveBusinessContext("tables");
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

  const [tablesResult, reservationsResult, customersResult, ordersResult] =
    await Promise.all([
      context.supabase
        .from("dining_tables")
        .select("*")
        .eq("business_id", context.businessId)
        .order("section", { ascending: true })
        .order("table_number", { ascending: true }),
      context.supabase
        .from("table_reservations")
        .select("*")
        .eq("business_id", context.businessId)
        .order("reservation_date", { ascending: true })
        .order("start_time", { ascending: true }),
      context.supabase
        .from("customers")
        .select("id, name, phone")
        .eq("business_id", context.businessId)
        .order("name", { ascending: true }),
      context.supabase
        .from("orders")
        .select("id, order_number, customer_name, status")
        .eq("business_id", context.businessId)
        .not("status", "in", '("delivered","cancelled")')
        .order("created_at", { ascending: false }),
    ]);

  const loadError =
    tablesResult.error?.message ??
    reservationsResult.error?.message ??
    customersResult.error?.message ??
    ordersResult.error?.message ??
    null;

  const orderNumberById = new Map(
    (ordersResult.data ?? []).map((o) => [o.id, o.order_number]),
  );

  const tables: DiningTableRecord[] = (tablesResult.data ?? []).map((row) => ({
    id: row.id,
    businessId: row.business_id,
    tableNumber: row.table_number,
    section: row.section,
    capacity: row.capacity,
    status: row.status,
    currentOrderId: row.current_order_id,
    currentOrderNumber: row.current_order_id
      ? orderNumberById.get(row.current_order_id) ?? null
      : null,
    notes: row.notes,
  }));

  const tableNumberById = new Map(tables.map((t) => [t.id, t.tableNumber]));

  const reservations: TableReservationRecord[] = (
    reservationsResult.data ?? []
  ).map((row) => ({
    id: row.id,
    businessId: row.business_id,
    tableId: row.table_id,
    tableNumber: row.table_id ? tableNumberById.get(row.table_id) ?? null : null,
    customerId: row.customer_id,
    guestName: row.guest_name,
    guestPhone: row.guest_phone,
    partySize: row.party_size,
    reservationDate: row.reservation_date,
    startTime: row.start_time,
    durationMinutes: row.duration_minutes,
    status: row.status,
    isWalkIn: row.is_walk_in,
    orderId: row.order_id,
    orderNumber: row.order_id
      ? orderNumberById.get(row.order_id) ?? null
      : null,
    notes: row.notes,
    seatedAt: row.seated_at,
    completedAt: row.completed_at,
  }));

  return (
    <TableManagement
      activeOrders={(ordersResult.data ?? []).map((o) => ({
        id: o.id,
        orderNumber: o.order_number,
        customerName: o.customer_name,
      }))}
      canManageTables={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      customers={(customersResult.data ?? []).map((c) => ({
        id: c.id,
        name: c.name,
        phone: c.phone,
      }))}
      loadError={loadError}
      reservations={reservations}
      tables={tables}
    />
  );
}
