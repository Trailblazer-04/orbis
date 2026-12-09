import { redirect } from "next/navigation";
import { InventoryManagement } from "@/components/inventory/inventory-management";
import { createClient } from "@/lib/supabase/server";
import type { InventoryMovement } from "@/lib/validations/inventory";

const MOVEMENT_PAGE_SIZE = 100;

export default async function InventoryPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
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
    throw membershipError;
  }
  if (!membership) {
    redirect("/onboarding");
  }

  const { data: products, error: productsError } = await supabase
    .from("products")
    .select("*")
    .eq("business_id", membership.business_id)
    .order("name", { ascending: true });

  const movements: InventoryMovement[] = [];
  let movementError: string | null = null;
  let offset = 0;

  while (true) {
    const { data, error } = await supabase
      .from("inventory_movements")
      .select("*")
      .eq("business_id", membership.business_id)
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
      canManage={membership.role === "owner" || membership.role === "admin"}
      loadError={productsError?.message ?? movementError}
      movements={movements}
      products={products ?? []}
    />
  );
}
