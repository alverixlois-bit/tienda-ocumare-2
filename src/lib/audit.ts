import { createClient } from "@/lib/supabase/server";

export interface AuditoriaParams {
  email?: string | null;
  accion: string;
  tabla?: string | null;
  registroId?: string | number | null;
  detalles: any;
}

/**
 * Registra una acción de auditoría en `public.auditoria_logs` usando las columnas reales:
 * (usuario, accion, detalles, admin_id, admin_alias, created_at).
 */
export async function registrarAccionAuditoria({
  email,
  accion,
  tabla,
  registroId,
  detalles,
}: AuditoriaParams): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    let adminAlias: string | null = null;
    if (user?.id) {
      const { data: perfil } = await (supabase as any)
        .from("perfiles_admin")
        .select("alias")
        .eq("id", user.id)
        .maybeSingle();
      adminAlias = perfil?.alias || null;
    }

    const usuario = email || user?.email || "sistema";
    const detallesJson = {
      tabla: tabla || null,
      registro_id: registroId !== undefined && registroId !== null ? String(registroId) : null,
      ...(typeof detalles === "string" ? { mensaje: detalles } : detalles || {}),
    };

    const { error } = await (supabase as any).from("auditoria_logs").insert({
      usuario,
      accion,
      detalles: detallesJson,
      admin_id: user?.id || null,
      admin_alias: adminAlias,
    });

    if (error) {
      console.warn("Aviso al registrar auditoría:", error.message);
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}
