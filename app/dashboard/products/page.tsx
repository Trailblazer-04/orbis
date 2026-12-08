import { redirect } from "next/navigation";
import { ProductManagement } from "@/components/products/product-management";
import { createClient } from "@/lib/supabase/server";

export default async function ProductsPage() {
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

  const { data, error } = await supabase
    .from("products")
    .select("*")
    .eq("business_id", membership.business_id)
    .order("created_at", { ascending: false });

  return (
    <ProductManagement
      canManage={membership.role === "owner" || membership.role === "admin"}
      loadError={error?.message ?? null}
      products={data ?? []}
    />
  );
}
