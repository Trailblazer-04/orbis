import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { createClient } from "@/lib/supabase/server";

export default async function DashboardLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: membership, error } = await supabase
    .from("business_members")
    .select("business_id")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true })
    .order("business_id", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!membership) {
    redirect("/onboarding");
  }

  const { data: business, error: businessError } = await supabase
    .from("businesses")
    .select("name")
    .eq("id", membership.business_id)
    .single();

  if (businessError) {
    throw businessError;
  }

  const fullName = user.user_metadata.full_name;
  const userName =
    typeof fullName === "string" && fullName.trim()
      ? fullName.trim()
      : user.email?.split("@")[0] || "there";

  return (
    <DashboardShell businessName={business.name} userName={userName}>
      {children}
    </DashboardShell>
  );
}
