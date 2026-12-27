import { createClient } from "@/lib/supabase/server";

export interface AdminSession {
  userId: string;
  email: string;
  nombre: string;
  alias: string;
  grado: number;
}

/**
 * Verifica en el servidor que exista sesión activa en Supabase Auth
 * Y que el usuario posea rol administrativo válido en `perfiles_admin` o `admin_perfiles`.
 */
export async function getAdminSession(): Promise<AdminSession | null> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) return null;

    const sb = supabase as any;

    const { data: perfil } = await sb
      .from("perfiles_admin")
      .select("id, email, nombre, alias, grado")
      .eq("id", user.id)
      .maybeSingle();

    if (perfil && (perfil.grado === 1 || perfil.grado === 2)) {
      return {
        userId: user.id,
        email: perfil.email || user.email || "",
        nombre: perfil.nombre || "Administrador",
        alias: perfil.alias || "@admin",
        grado: Number(perfil.grado),
      };
    }

    const { data: perfilNuevo } = await sb
      .from("admin_perfiles")
      .select("id, nombre_completo, alias, rol")
      .eq("id", user.id)
      .maybeSingle();

    if (
      perfilNuevo &&
      ["superadmin", "operador", "logistica"].includes(String(perfilNuevo.rol))
    ) {
      return {
        userId: user.id,
        email: user.email || "",
        nombre: perfilNuevo.nombre_completo || "Operador",
        alias: perfilNuevo.alias || "@operador",
        grado: perfilNuevo.rol === "superadmin" ? 1 : 2,
      };
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Exige una sesión administrativa válida en Server Actions.
 * Lanza error legible si no hay sesión o el rol no es autorizado.
 */
export async function requireAdmin(): Promise<AdminSession> {
  const session = await getAdminSession();
  if (!session) {
    throw new Error("Acceso denegado: requiere sesión autenticada con rol de vendedor/administrador.");
  }
  return session;
}
