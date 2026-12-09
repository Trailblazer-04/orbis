import "server-only";

import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";

export const ACTIVE_BUSINESS_COOKIE = "orbis-active-business";

export async function getActiveBusinessContext() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) {
    return { status: "error" as const, error: authError };
  }
  if (!user) {
    return { status: "unauthenticated" as const };
  }

  const { data: memberships, error: membershipError } = await supabase
    .from("business_members")
    .select("business_id, role, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true })
    .order("business_id", { ascending: true });

  if (membershipError) {
    return { status: "error" as const, error: membershipError };
  }
  if (!memberships?.length) {
    return { status: "no-business" as const };
  }

  const cookieStore = await cookies();
  const selectedBusinessId = cookieStore.get(ACTIVE_BUSINESS_COOKIE)?.value;
  const membership =
    memberships.find((item) => item.business_id === selectedBusinessId) ??
    memberships[0];

  return {
    status: "ready" as const,
    supabase,
    user,
    membership,
    memberships,
    businessId: membership.business_id,
  };
}
