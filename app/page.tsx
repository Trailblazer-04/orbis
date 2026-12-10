import { LandingPage } from "@/components/landing/landing-page";
import { createClient } from "@/lib/supabase/server";

export default async function Home() {
  let isAuthenticated = false;

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    isAuthenticated = Boolean(user);
  } catch {
    isAuthenticated = false;
  }

  return <LandingPage isAuthenticated={isAuthenticated} />;
}
