"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/supabase/auth";
import { registrarAccionAuditoria } from "@/lib/audit";
import { extraerMensajeSupabase } from "@/services/catalog.service";
import { DEFAULT_STORE_NAME, DEFAULT_STORE_SLOGAN } from "@/services/config.service";
import type { StorefrontConfig, StorefrontHistoryEntry } from "@/types/storefront-config";
import { DEFAULT_STOREFRONT_CONFIG, normalizarStorefrontConfig } from "@/lib/storefront-config";

export interface TasaBCVResponse {
  success: boolean;
  tasa?: number;
  updatedAt?: string;
  error?: string;
}

export interface ConfiguracionTiendaData {
  nombre_tienda?: string | null;
  slogan?: string | null;
  telefono_tienda?: string | null;
  whatsapp_principal?: string | null;
  tasa_bcv: number;
  updated_at: string | null;
  instagram_url?: string | null;
  tiktok_url?: string | null;
  facebook_url?: string | null;
  telegram_url?: string | null;
  whatsapp_1?: string | null;
  whatsapp_1_nombre?: string | null;
  whatsapp_2?: string | null;
  whatsapp_2_nombre?: string | null;
  whatsapp_3?: string | null;
  whatsapp_3_nombre?: string | null;
  pago_movil_banco?: string | null;
  pago_movil_telefono?: string | null;
  pago_movil_cedula?: string | null;
  transferencia_banco?: string | null;
  transferencia_cuenta?: string | null;
  transferencia_beneficiario?: string | null;
  transferencia_rif?: string | null;
  binance_pay_email?: string | null;
  binance_pay_id?: string | null;
  otros_metodos_pago?: string | null;
  moneda_secundaria?: string;
  tasas_monedas?: Record<string, number>;
  vista_catalogo_config?: StorefrontConfig | null;
  vista_catalogo_borrador?: StorefrontConfig | null;
  vista_catalogo_historial?: StorefrontHistoryEntry[] | null;
  config_version?: number;
}

export interface CuentaBancaria {
  id?: string;
  tienda_id?: string;
  tipo: "pago_movil" | "transferencia" | "binance" | "zelle" | "efectivo" | "otro";
  nombre: string;
  datos: Record<string, string>;
  activo: boolean;
  orden: number;
}

export interface CanalContacto {
  id?: string;
  tienda_id?: string;
  tipo: "whatsapp" | "instagram" | "tiktok" | "telegram" | "facebook" | "email" | "otro";
  valor: string;
  etiqueta?: string;
  activo: boolean;
  orden: number;
}

function revalidarTodo() {
  revalidatePath("/");
  revalidatePath("/catalogo");
  revalidatePath("/pedido");
  revalidatePath("/admin");
}

const COLUMNAS_CONFIG = new Set([
  "tasa_bcv",
  "nombre_tienda",
  "slogan",
  "telefono_tienda",
  "whatsapp_principal",
  "instagram_url",
  "tiktok_url",
  "facebook_url",
  "telegram_url",
  "pago_movil_banco",
  "pago_movil_telefono",
  "pago_movil_cedula",
  "transferencia_banco",
  "transferencia_cuenta",
  "transferencia_beneficiario",
  "transferencia_rif",
  "binance_pay_email",
  "binance_pay_id",
  "otros_metodos_pago",
  "banner_principal_url",
  "color_primario",
  "color_secundario",
  "mostrar_ofertas",
  "moneda_secundaria",
  "tasas_monedas",
  "vista_catalogo_config",
  "vista_catalogo_borrador",
  "vista_catalogo_historial",
  "config_version",
]);

export async function obtenerConfiguracionTienda(): Promise<ConfiguracionTiendaData> {
  const empty: ConfiguracionTiendaData = {
    nombre_tienda: DEFAULT_STORE_NAME,
    slogan: DEFAULT_STORE_SLOGAN,
    telefono_tienda: "",
    whatsapp_principal: "",
    tasa_bcv: 0,
    updated_at: null,
    instagram_url: "",
    tiktok_url: "",
    facebook_url: "",
    telegram_url: "",
    pago_movil_banco: "",
    pago_movil_telefono: "",
    pago_movil_cedula: "",
    transferencia_banco: "",
    transferencia_cuenta: "",
    transferencia_beneficiario: "",
    transferencia_rif: "",
    binance_pay_email: "",
    binance_pay_id: "",
    otros_metodos_pago: "",
  };

  try {
    const supabase = await createClient();
    const { data, error } = await (supabase as any)
      .from("configuracion_tienda")
      .select("*")
      .eq("id", 1)
      .maybeSingle();

    if (error || !data) return empty;

    return {
      ...empty,
      ...data,
      tasa_bcv: Number(data.tasa_bcv) || 0,
      whatsapp_1: data.whatsapp_principal || "",
      whatsapp_1_nombre: "Atención Principal",
    };
  } catch {
    return empty;
  }
}

export async function guardarBorradorVistaCatalogoAction(
  config: StorefrontConfig
): Promise<{ success: boolean; config?: StorefrontConfig; error?: string }> {
  try {
    const admin = await requireAdmin();
    const supabase = await createClient();
    const normalized = normalizarStorefrontConfig(config);

    const { error } = await (supabase as any)
      .from("configuracion_tienda")
      .update({
        vista_catalogo_borrador: normalized,
        updated_at: new Date().toISOString(),
      })
      .eq("id", 1);

    if (error) {
      return { success: false, error: extraerMensajeSupabase(error) };
    }

    await registrarAccionAuditoria({
      email: admin.email,
      accion: "guardar_borrador_vista_catalogo",
      tabla: "configuracion_tienda",
      registroId: "1",
      detalles: { preset: normalized.preset },
    });

    revalidatePath("/admin");
    return { success: true, config: normalized };
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function publicarVistaCatalogoAction(
  config: StorefrontConfig,
  nota?: string
): Promise<{
  success: boolean;
  config?: StorefrontConfig;
  version?: number;
  historial?: StorefrontHistoryEntry[];
  error?: string;
}> {
  try {
    const admin = await requireAdmin();
    const supabase = await createClient();
    const sb = supabase as any;

    const { data: actual } = await sb
      .from("configuracion_tienda")
      .select("vista_catalogo_config, vista_catalogo_historial, config_version")
      .eq("id", 1)
      .maybeSingle();

    const prevVersion = Number(actual?.config_version) || 1;
    const nextVersion = prevVersion + 1;
    const prevHistorial: StorefrontHistoryEntry[] = Array.isArray(actual?.vista_catalogo_historial)
      ? actual.vista_catalogo_historial
      : [];

    const prevConfig = actual?.vista_catalogo_config
      ? normalizarStorefrontConfig(actual.vista_catalogo_config)
      : null;

    const nuevoHistorial: StorefrontHistoryEntry[] = prevConfig
      ? [
          {
            version: prevVersion,
            savedAt: new Date().toISOString(),
            savedBy: admin.email,
            nota: nota || `Versión ${prevVersion}`,
            config: prevConfig,
          },
          ...prevHistorial,
        ].slice(0, 15)
      : prevHistorial;

    const normalized = {
      ...normalizarStorefrontConfig(config),
      version: nextVersion,
    };

    const { error } = await sb
      .from("configuracion_tienda")
      .update({
        vista_catalogo_config: normalized,
        vista_catalogo_borrador: normalized,
        vista_catalogo_historial: nuevoHistorial,
        config_version: nextVersion,
        updated_at: new Date().toISOString(),
      })
      .eq("id", 1);

    if (error) {
      return { success: false, error: extraerMensajeSupabase(error) };
    }

    await registrarAccionAuditoria({
      email: admin.email,
      accion: "publicar_vista_catalogo",
      tabla: "configuracion_tienda",
      registroId: "1",
      detalles: { version: nextVersion, preset: normalized.preset, nota },
    });

    revalidarTodo();
    return {
      success: true,
      config: normalized,
      version: nextVersion,
      historial: nuevoHistorial,
    };
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function restaurarDefectoVistaCatalogoAction(): Promise<{
  success: boolean;
  config?: StorefrontConfig;
  error?: string;
}> {
  const res = await publicarVistaCatalogoAction(
    DEFAULT_STOREFRONT_CONFIG,
    "Restauración a configuración por defecto"
  );
  return {
    success: res.success,
    config: res.config,
    error: res.error,
  };
}

export async function guardarEnConfiguracionTienda(
  payload: Record<string, any>
): Promise<{ success: boolean; error?: string }> {
  try {
    await requireAdmin();
    const supabase = await createClient();

    const filtered: Record<string, any> = { updated_at: new Date().toISOString() };
    for (const [k, v] of Object.entries(payload)) {
      if (COLUMNAS_CONFIG.has(k)) {
        filtered[k] = v;
      }
    }

    const { error } = await (supabase as any)
      .from("configuracion_tienda")
      .upsert({ id: 1, ...filtered }, { onConflict: "id" });

    if (error) {
      return { success: false, error: extraerMensajeSupabase(error) };
    }

    revalidarTodo();
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function guardarMarcaTienda(datos: {
  nombre_tienda: string;
  slogan: string;
  telefono_tienda: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const admin = await requireAdmin();
    const payload = {
      nombre_tienda: datos.nombre_tienda?.trim() ?? "",
      slogan: datos.slogan?.trim() ?? "",
      telefono_tienda: datos.telefono_tienda?.trim() ?? "",
    };

    const res = await guardarEnConfiguracionTienda(payload);
    if (res.success) {
      await registrarAccionAuditoria({
        email: admin.email,
        accion: "marca_tienda_actualizada",
        tabla: "configuracion_tienda",
        registroId: 1,
        detalles: payload,
      });
    }
    return res;
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function actualizarRedesYContactos(
  formData: FormData
): Promise<{ success: boolean; error?: string }> {
  try {
    const admin = await requireAdmin();
    const payload: Record<string, any> = {};
    const map: Record<string, string> = {
      instagram_url: "instagram_url",
      tiktok_url: "tiktok_url",
      facebook_url: "facebook_url",
      telegram_url: "telegram_url",
      whatsapp_principal: "whatsapp_principal",
      whatsapp_1: "whatsapp_principal",
    };

    for (const [field, col] of Object.entries(map)) {
      const val = formData.get(field);
      if (val !== null) {
        payload[col] = val.toString().trim() || null;
      }
    }

    const res = await guardarEnConfiguracionTienda(payload);
    if (res.success) {
      await registrarAccionAuditoria({
        email: admin.email,
        accion: "canales_contacto_actualizados",
        tabla: "configuracion_tienda",
        registroId: 1,
        detalles: { campos: Object.keys(payload) },
      });
    }
    return res;
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function actualizarMetodosPago(
  formData: FormData
): Promise<{ success: boolean; error?: string }> {
  try {
    const admin = await requireAdmin();
    const campos = [
      "pago_movil_banco",
      "pago_movil_telefono",
      "pago_movil_cedula",
      "transferencia_banco",
      "transferencia_cuenta",
      "transferencia_beneficiario",
      "transferencia_rif",
      "binance_pay_email",
      "binance_pay_id",
      "otros_metodos_pago",
      "facebook_url",
      "instagram_url",
      "tiktok_url",
      "telegram_url",
    ];

    const payload: Record<string, any> = {};
    for (const c of campos) {
      const val = formData.get(c);
      if (val !== null) {
        payload[c] = val.toString().trim() || null;
      }
    }

    const res = await guardarEnConfiguracionTienda(payload);
    if (res.success) {
      await registrarAccionAuditoria({
        email: admin.email,
        accion: "metodos_pago_actualizados",
        tabla: "configuracion_tienda",
        registroId: 1,
        detalles: { campos: Object.keys(payload) },
      });
    }
    return res;
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function actualizarDatosTienda(params: {
  tiendaId?: string;
  nombre: string;
  telefono: string;
  modoOfertas: boolean;
  permiteAbono?: boolean;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const admin = await requireAdmin();
    const res = await guardarEnConfiguracionTienda({
      nombre_tienda: params.nombre.trim(),
      telefono_tienda: params.telefono.trim(),
      mostrar_ofertas: Boolean(params.modoOfertas),
    });

    if (res.success) {
      await registrarAccionAuditoria({
        email: admin.email,
        accion: "datos_tienda_actualizados",
        tabla: "configuracion_tienda",
        registroId: 1,
        detalles: params,
      });
    }
    return res;
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function obtenerTasaBCV(): Promise<{
  tasa_bcv: number;
  updated_at: string | null;
}> {
  try {
    const supabase = await createClient();
    const { data } = await supabase
      .from("configuracion_tienda")
      .select("tasa_bcv, updated_at")
      .eq("id", 1)
      .maybeSingle();

    return {
      tasa_bcv: Number(data?.tasa_bcv) || 0,
      updated_at: data?.updated_at || null,
    };
  } catch {
    return { tasa_bcv: 0, updated_at: null };
  }
}

export async function actualizarTasaBCV(
  formDataOrValue: FormData | number | string
): Promise<TasaBCVResponse> {
  try {
    const admin = await requireAdmin();
    let valorStr = "";
    if (formDataOrValue instanceof FormData) {
      const formVal = formDataOrValue.get("tasa_bcv");
      if (typeof formVal === "string") valorStr = formVal.trim();
    } else {
      valorStr = String(formDataOrValue).trim();
    }

    const tasaNumerica = parseFloat(valorStr.replace(",", "."));
    if (!Number.isFinite(tasaNumerica) || tasaNumerica <= 0) {
      return { success: false, error: "La tasa BCV debe ser un número válido mayor a 0." };
    }

    const tasaFinal = Number(tasaNumerica.toFixed(4));
    const nowIso = new Date().toISOString();
    const supabase = await createClient();
    const sb = supabase as any;

    const { error } = await sb
      .from("configuracion_tienda")
      .upsert({ id: 1, tasa_bcv: tasaFinal, updated_at: nowIso }, { onConflict: "id" });

    if (error) {
      return { success: false, error: extraerMensajeSupabase(error) };
    }

    // Mantener sincronizada la tabla secundaria tienda_config si existe
    await sb
      .from("tienda_config")
      .update({ tasa_bcv: tasaFinal, updated_at: nowIso })
      .eq("id", 1);

    await registrarAccionAuditoria({
      email: admin.email,
      accion: "tasa_bcv_actualizada",
      tabla: "configuracion_tienda",
      registroId: 1,
      detalles: { tasa_bcv: tasaFinal },
    });

    revalidarTodo();
    return { success: true, tasa: tasaFinal, updatedAt: nowIso };
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function obtenerCuentasBancarias(): Promise<CuentaBancaria[]> {
  try {
    const supabase = await createClient();
    const { data, error } = await (supabase as any)
      .from("cuentas_bancarias")
      .select("*")
      .order("orden", { ascending: true })
      .order("created_at", { ascending: true });

    if (error || !Array.isArray(data)) return [];
    return data.map((row: any) => ({
      id: row.id,
      tienda_id: row.tienda_id,
      tipo: row.tipo,
      nombre: row.nombre,
      datos: typeof row.datos === "object" && row.datos !== null ? row.datos : {},
      activo: Boolean(row.activo),
      orden: Number(row.orden) || 0,
    }));
  } catch {
    return [];
  }
}

export async function guardarCuentaBancaria(
  cuenta: CuentaBancaria
): Promise<{ success: boolean; error?: string; data?: any }> {
  try {
    const admin = await requireAdmin();
    const supabase = await createClient();
    const sb = supabase as any;

    const payload = {
      tipo: cuenta.tipo,
      nombre: cuenta.nombre.trim(),
      datos: cuenta.datos || {},
      activo: cuenta.activo !== undefined ? cuenta.activo : true,
      orden: typeof cuenta.orden === "number" ? cuenta.orden : 0,
      updated_at: new Date().toISOString(),
    };

    const res = cuenta.id
      ? await sb.from("cuentas_bancarias").update(payload).eq("id", cuenta.id).select().single()
      : await sb.from("cuentas_bancarias").insert(payload).select().single();

    if (res.error) return { success: false, error: extraerMensajeSupabase(res.error) };

    await registrarAccionAuditoria({
      email: admin.email,
      accion: cuenta.id ? "cuenta_bancaria_actualizada" : "cuenta_bancaria_creada",
      tabla: "cuentas_bancarias",
      registroId: res.data?.id || cuenta.id,
      detalles: { nombre: cuenta.nombre, tipo: cuenta.tipo },
    });

    revalidarTodo();
    return { success: true, data: res.data };
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function eliminarCuentaBancaria(
  id: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const admin = await requireAdmin();
    const supabase = await createClient();
    const { error } = await (supabase as any).from("cuentas_bancarias").delete().eq("id", id);
    if (error) return { success: false, error: extraerMensajeSupabase(error) };

    await registrarAccionAuditoria({
      email: admin.email,
      accion: "cuenta_bancaria_eliminada",
      tabla: "cuentas_bancarias",
      registroId: id,
      detalles: { id },
    });

    revalidarTodo();
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function obtenerCanalesContacto(): Promise<CanalContacto[]> {
  try {
    const supabase = await createClient();
    const { data, error } = await (supabase as any)
      .from("canales_contacto")
      .select("*")
      .order("orden", { ascending: true })
      .order("created_at", { ascending: true });

    if (error || !Array.isArray(data)) return [];
    return data.map((row: any) => ({
      id: row.id,
      tienda_id: row.tienda_id,
      tipo: row.tipo,
      valor: row.valor,
      etiqueta: row.etiqueta || "",
      activo: Boolean(row.activo),
      orden: Number(row.orden) || 0,
    }));
  } catch {
    return [];
  }
}

export async function guardarCanalContacto(
  canal: CanalContacto
): Promise<{ success: boolean; error?: string; data?: any }> {
  try {
    const admin = await requireAdmin();
    const supabase = await createClient();
    const sb = supabase as any;

    const payload = {
      tipo: canal.tipo,
      valor: canal.valor.trim(),
      etiqueta: canal.etiqueta ? canal.etiqueta.trim() : null,
      activo: canal.activo !== undefined ? canal.activo : true,
      orden: typeof canal.orden === "number" ? canal.orden : 0,
      updated_at: new Date().toISOString(),
    };

    const res = canal.id
      ? await sb.from("canales_contacto").update(payload).eq("id", canal.id).select().single()
      : await sb.from("canales_contacto").insert(payload).select().single();

    if (res.error) return { success: false, error: extraerMensajeSupabase(res.error) };

    await registrarAccionAuditoria({
      email: admin.email,
      accion: canal.id ? "canal_contacto_actualizado" : "canal_contacto_creado",
      tabla: "canales_contacto",
      registroId: res.data?.id || canal.id,
      detalles: { tipo: canal.tipo, valor: canal.valor },
    });

    revalidarTodo();
    return { success: true, data: res.data };
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function eliminarCanalContacto(
  id: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const admin = await requireAdmin();
    const supabase = await createClient();
    const { error } = await (supabase as any).from("canales_contacto").delete().eq("id", id);
    if (error) return { success: false, error: extraerMensajeSupabase(error) };

    await registrarAccionAuditoria({
      email: admin.email,
      accion: "canal_contacto_eliminado",
      tabla: "canales_contacto",
      registroId: id,
      detalles: { id },
    });

    revalidarTodo();
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function actualizarMultimonedaAction(params: {
  moneda_secundaria: string;
  tasas_monedas: Record<string, number>;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const admin = await requireAdmin();
    const codigo = String(params.moneda_secundaria || "VES").toUpperCase();
    const tasasLimpias: Record<string, number> = {};
    for (const [k, v] of Object.entries(params.tasas_monedas || {})) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0) {
        tasasLimpias[k.toUpperCase()] = Number(n.toFixed(4));
      }
    }

    const payload: Record<string, any> = {
      moneda_secundaria: codigo,
      tasas_monedas: tasasLimpias,
    };
    if (tasasLimpias.VES) {
      payload.tasa_bcv = tasasLimpias.VES;
    }

    const res = await guardarEnConfiguracionTienda(payload);
    if (res.success) {
      await registrarAccionAuditoria({
        email: admin.email,
        accion: "multimoneda_actualizada",
        tabla: "configuracion_tienda",
        registroId: 1,
        detalles: { moneda_secundaria: codigo, tasas_monedas: tasasLimpias },
      });
    }
    return res;
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function guardarMetodoPago(
  params: any
): Promise<{ success: boolean; error?: string }> {
  return guardarCuentaBancaria(params);
}

export async function obtenerConfiguracionCompleta() {
  const [config, cuentas, canales] = await Promise.all([
    obtenerConfiguracionTienda(),
    obtenerCuentasBancarias(),
    obtenerCanalesContacto(),
  ]);
  return { config, cuentas, canales };
}
