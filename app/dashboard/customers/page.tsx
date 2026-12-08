import { redirect } from "next/navigation";
import { CustomerManagement } from "@/components/customers/customer-management";
import { createClient } from "@/lib/supabase/server";
import type { Customer } from "@/lib/validations/customer";

export default async function CustomersPage() {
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
    .from("customers")
    .select("*")
    .eq("business_id", membership.business_id)
    .order("created_at", { ascending: false });

  return (
    <CustomerManagement
      canManage={membership.role === "owner" || membership.role === "admin"}
      customers={data ?? []}
      loadError={error?.message ?? null}
    />
  );
}
