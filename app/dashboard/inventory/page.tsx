import { redirect } from "next/navigation";
import { InventoryManagement } from "@/components/inventory/inventory-management";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import type { InventoryMovement } from "@/lib/validations/inventory";

const MOVEMENT_PAGE_SIZE = 100;

export default async function InventoryPage() {
  const context = await getActiveBusinessContext("inventory");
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

  const { data: products, error: productsError } = await context.supabase
    .from("products")
    .select("*")
    .eq("business_id", context.businessId)
    .order("name", { ascending: true });

  const movements: InventoryMovement[] = [];
  let movementError: string | null = null;
  let offset = 0;

  while (true) {
    const { data, error } = await context.supabase
      .from("inventory_movements")
      .select("*")
      .eq("business_id", context.businessId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + MOVEMENT_PAGE_SIZE - 1);

    if (error) {
      movementError = error.message;
      break;
    }

    movements.push(...data);
    if (data.length < MOVEMENT_PAGE_SIZE) {
      break;
    }
    offset += MOVEMENT_PAGE_SIZE;
  }

  return (
    <InventoryManagement
      canManage={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      isRestaurantBusiness={context.industryKey === "restaurant"}
      loadError={productsError?.message ?? movementError}
      movements={movements}
      products={products ?? []}
    />
  );
}
