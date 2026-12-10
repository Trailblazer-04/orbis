import { redirect } from "next/navigation";

export default function KitchenRedirectPage() {
  redirect("/dashboard/orders?tab=kitchen");
}
