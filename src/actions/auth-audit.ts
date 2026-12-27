"use server";

import { createClient } from "@/lib/supabase/server";

export type EventoSesionTipo =
  | "login_exitoso"
  | "login_fallido"
  | "logout"
  | "acceso_denegado"
  | "password_reset_solicitado"
  | "password_actualizado";

/**
 * Registra eventos de autenticación y sesión de administradores en `public.auditoria_logs`.
 */
export async function registrarEventoSesionAction(params: {
  tipo: EventoSesionTipo;
  email?: string;
  motivo?: string;
}): Promise<{ success: boolean }> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    let alias: string | null = null;
    if (user?.id) {
      const { data: perfil } = await (supabase as any)
        .from("perfiles_admin")
        .select("alias")
        .eq("id", user.id)
        .maybeSingle();
      alias = perfil?.alias || null;
    }

    await (supabase as any).from("auditoria_logs").insert({
      usuario: params.email || user?.email || "desconocido",
      accion: params.tipo,
      admin_id: user?.id || null,
      admin_alias: alias,
      detalles: {
        tabla: "auth",
        motivo: params.motivo || null,
        timestamp: new Date().toISOString(),
      },
    });

    if (params.tipo === "logout" && user?.id) {
      await (supabase as any)
        .from("perfiles_admin")
        .update({ en_linea: false, ultima_conexion: new Date().toISOString() })
        .eq("id", user.id);
    }

    if (params.tipo === "login_exitoso" && user?.id) {
      await (supabase as any)
        .from("perfiles_admin")
        .update({ en_linea: true, ultima_conexion: new Date().toISOString() })
        .eq("id", user.id);
    }

    return { success: true };
  } catch {
    return { success: false };
  }
}

/**
 * Registra un error real de aplicación en `public.errores_sistema` para trazabilidad y exportación.
 */
export async function registrarErrorSistemaAction(params: {
  modulo: string;
  accion?: string;
  mensaje: string;
  detalle?: Record<string, any>;
  severidad?: "info" | "warning" | "error" | "critical";
}): Promise<void> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    await (supabase as any).from("errores_sistema").insert({
      modulo: params.modulo,
      accion: params.accion || null,
      mensaje: params.mensaje.slice(0, 1000),
      detalle: params.detalle || {},
      severidad: params.severidad || "error",
      usuario_id: user?.id || null,
      usuario_email: user?.email || null,
    });
  } catch {
    // No bloquear el flujo principal si falla el logger
  }
}
