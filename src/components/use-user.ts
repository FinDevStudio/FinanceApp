"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

/** undefined while checking, null when signed out. */
export function useUser() {
  const [email, setEmail] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    try {
      const db = createClient();
      db.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? null));
      const { data } = db.auth.onAuthStateChange((_event, session) => setEmail(session?.user.email ?? null));
      return () => data.subscription.unsubscribe();
    } catch {
      setEmail(null);
    }
  }, []);
  return email;
}
