import { redirect } from "next/navigation";
import { AssistantChat } from "@/components/assistant/assistant-chat";
import { getActiveBusinessContext } from "@/lib/business-workspace";

export default async function CommandCenterPage() {
  const context = await getActiveBusinessContext("command-center");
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

  return <AssistantChat />;
}
