import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

let browserClient: SupabaseClient<Database> | null = null;

/**
 * Cliente singleton de Supabase para Client Components (navegador).
 * Reutiliza la misma instancia para evitar múltiples canales Realtime y overhead.
 */
export function createClient(): SupabaseClient<Database> {
  if (typeof window !== "undefined" && browserClient) {
    return browserClient;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      "Faltan las variables de entorno NEXT_PUBLIC_SUPABASE_URL o NEXT_PUBLIC_SUPABASE_ANON_KEY"
    );
  }

  const client = createBrowserClient(
    supabaseUrl,
    supabaseAnonKey
  ) as unknown as SupabaseClient<Database>;

  if (typeof window !== "undefined") {
    browserClient = client;
  }

  return client;
}
