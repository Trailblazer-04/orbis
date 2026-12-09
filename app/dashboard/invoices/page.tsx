import { redirect } from "next/navigation";
import { InvoiceManagement } from "@/components/consulting/invoice-management";
import { getActiveBusinessContext } from "@/lib/business-workspace";

export default async function InvoicesPage() {
  const context = await getActiveBusinessContext("invoices");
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

  const [invoicesResult, engagementsResult] = await Promise.all([
    context.supabase
      .from("engagement_invoices")
      .select("*")
      .eq("business_id", context.businessId)
      .order("due_date", { ascending: true })
      .order("created_at", { ascending: false }),
    context.supabase
      .from("engagements")
      .select(
        "id, engagement_number, title, client_name, fee_amount, amount_paid",
      )
      .eq("business_id", context.businessId)
      .order("deadline", { ascending: true }),
  ]);

  const loadError =
    invoicesResult.error?.message ?? engagementsResult.error?.message ?? null;

  return (
    <InvoiceManagement
      canManage={
        context.membership.role === "owner" ||
        context.membership.role === "admin"
      }
      engagements={engagementsResult.data ?? []}
      invoices={invoicesResult.data ?? []}
      loadError={loadError}
    />
  );
}
