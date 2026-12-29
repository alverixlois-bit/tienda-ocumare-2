/**
 * Servicio compartido de Configuración (tasa BCV, pagos, canales y puntos de entrega).
 * Fuente única de verdad: `public.configuracion_tienda` (id = 1).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { extraerMensajeSupabase } from "./catalog.service";
import type { StorefrontConfig } from "@/types/storefront-config";
import { normalizarStorefrontConfig } from "@/lib/storefront-config";

export const DEFAULT_STORE_NAME = "Encargos Boutique";
export const DEFAULT_STORE_SLOGAN = "Importación Boutique Por Encargo con Abono 50%";

export interface TiendaConfigPublica {
  tasa_bcv: number;
  nombre_tienda: string;
  slogan: string;
  telefono_tienda: string;
  whatsapp_principal: string;
  instagram_url: string;
  tiktok_url: string;
  facebook_url: string;
  telegram_url: string;
  pago_movil_banco: string;
  pago_movil_telefono: string;
  pago_movil_cedula: string;
  transferencia_banco: string;
  transferencia_cuenta: string;
  transferencia_beneficiario: string;
  transferencia_rif: string;
  binance_pay_email: string;
  binance_pay_id: string;
  otros_metodos_pago: string;
  moneda_secundaria: string;
  tasas_monedas: Record<string, number>;
  vista_catalogo_config: StorefrontConfig;
  config_version: number;
  updated_at: string | null;
}

export async function obtenerConfiguracionPublica(
  supabase: SupabaseClient<any>
): Promise<{ data: TiendaConfigPublica | null; error: string | null }> {
  try {
    const { data, error } = await supabase
      .from("configuracion_tienda")
      .select("*")
      .eq("id", 1)
      .maybeSingle();

    if (error) {
      return { data: null, error: extraerMensajeSupabase(error) };
    }

    if (!data) {
      return { data: null, error: "No existe configuración inicial en configuracion_tienda (id=1)." };
    }

    return {
      data: {
        tasa_bcv: Number(data.tasa_bcv) || 0,
        nombre_tienda: data.nombre_tienda || DEFAULT_STORE_NAME,
        slogan: data.slogan || DEFAULT_STORE_SLOGAN,
        telefono_tienda: data.telefono_tienda || "",
        whatsapp_principal: data.whatsapp_principal || "",
        instagram_url: data.instagram_url || "",
        tiktok_url: data.tiktok_url || "",
        facebook_url: data.facebook_url || "",
        telegram_url: data.telegram_url || "",
        pago_movil_banco: data.pago_movil_banco || "",
        pago_movil_telefono: data.pago_movil_telefono || "",
        pago_movil_cedula: data.pago_movil_cedula || "",
        transferencia_banco: data.transferencia_banco || "",
        transferencia_cuenta: data.transferencia_cuenta || "",
        transferencia_beneficiario: data.transferencia_beneficiario || "",
        transferencia_rif: data.transferencia_rif || "",
        binance_pay_email: data.binance_pay_email || "",
        binance_pay_id: data.binance_pay_id || "",
        otros_metodos_pago: data.otros_metodos_pago || "",
        moneda_secundaria: data.moneda_secundaria || "VES",
        tasas_monedas:
          data.tasas_monedas && typeof data.tasas_monedas === "object"
            ? data.tasas_monedas
            : { VES: Number(data.tasa_bcv) || 896.12 },
        vista_catalogo_config: normalizarStorefrontConfig(data.vista_catalogo_config),
        config_version: Number(data.config_version) || 1,
        updated_at: data.updated_at || null,
      },
      error: null,
    };
  } catch (err) {
    return { data: null, error: extraerMensajeSupabase(err) };
  }
}

export async function obtenerTasaBcvActual(
  supabase: SupabaseClient<any>
): Promise<{ tasa: number; updatedAt: string | null; error: string | null }> {
  const { data, error } = await supabase
    .from("configuracion_tienda")
    .select("tasa_bcv, updated_at")
    .eq("id", 1)
    .maybeSingle();

  if (error) {
    return { tasa: 0, updatedAt: null, error: extraerMensajeSupabase(error) };
  }

  return {
    tasa: Number(data?.tasa_bcv) || 0,
    updatedAt: data?.updated_at || null,
    error: null,
  };
}
