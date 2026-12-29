/**
 * Servicio compartido de Pedidos y CRM básico (Web Admin, Rastreo Comprador y App Móvil).
 * Mapea estrictamente al esquema real de `public.ordenes`.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { OrdenRow, EstadoOrden } from "@/types/database.types";
import { extraerMensajeSupabase } from "./catalog.service";

export const COMPROBANTES_BUCKET = "comprobantes";
export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;
export const ALLOWED_RECEIPT_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
];

export interface ClienteResumenCRM {
  clave: string;
  nombre: string;
  cedula: string;
  telefono: string;
  totalPedidos: number;
  totalGastadoUsd: number;
  totalAbonadoUsd: number;
  saldoPendienteUsd: number;
  ultimoPedidoFecha: string;
  ultimoPedidoCodigo: string;
  estados: string[];
}

export function normalizarOrden(row: any): OrdenRow {
  const totalUsd = Number(row.total_usd ?? row.monto_total_usd ?? 0);
  const abonadoUsd = Number(row.monto_abonado_usd ?? row.monto_abono_50_usd ?? 0);
  const saldoUsd = Number(
    row.saldo_pendiente_usd ?? Math.max(0, totalUsd - abonadoUsd)
  );
  const tasa = Number(row.tasa_bcv ?? row.tasa_bcv_momento ?? 0);
  const totalVes = Number(row.total_ves ?? totalUsd * tasa);
  const metodoRaw = String(row.agencia_envio || row.tipo_entrega || "").toLowerCase();
  const metodoEntrega: "zoom" | "mrw" | "tealca" | "personal" =
    row.tipo_entrega === "entrega_personal" || metodoRaw.includes("personal")
      ? "personal"
      : metodoRaw.includes("mrw")
      ? "mrw"
      : metodoRaw.includes("tealca")
      ? "tealca"
      : "zoom";

  return {
    id: String(row.id),
    numero: row.codigo_orden || row.numero_orden || row.numero || String(row.id).slice(0, 8),
    tienda_id: "",
    cliente_id: null,
    cliente_nombre: row.cliente_nombre || "Cliente",
    cliente_telefono: row.cliente_telefono || "",
    cliente_email: null,
    cliente_cedula: row.cliente_cedula || "",
    direccion_entrega: row.agencia_envio || row.direccion_envio || "",
    metodo_entrega: metodoEntrega,
    modalidad_pago: row.modalidad_pago === "100_porciento" ? "completo" : "abono",
    estado: (row.estatus || row.estado || row.estado_pago || "pendiente_validar") as EstadoOrden,
    moneda_base: "USD",
    tasa_cambio_bcv: tasa.toFixed(4),
    subtotal_usd: totalUsd.toFixed(2),
    total_usd: totalUsd.toFixed(2),
    total_ves_exacto: totalVes.toFixed(2),
    total_ves: totalVes.toFixed(2),
    monto_inicial_usd: abonadoUsd.toFixed(2),
    monto_inicial_ves: (abonadoUsd * tasa).toFixed(2),
    saldo_pendiente_usd: saldoUsd.toFixed(2),
    saldo_pendiente_ves: (saldoUsd * tasa).toFixed(2),
    redondeo_ves_entero: false,
    comprobante_url: row.capture_pago_url || row.comprobante_url || null,
    referencia_pago: row.referencia_pago || null,
    notas: null,
    pin_entrega: row.pin_entrega || null,
    tipo_entrega: row.tipo_entrega || null,
    punto_entrega_id: row.punto_entrega_id || null,
    fecha_entrega: row.entrega_fecha || null,
    hora_entrega: row.entrega_hora || null,
    metodo_pago_sitio: row.metodo_saldo_sitio || null,
    denominacion_billete: row.denominacion_billete || null,
    tipo_pago: row.modalidad_pago === "100_porciento" ? "total_100" : "abono_50",
    monto_abonado_usd: abonadoUsd,
    monto_restante_usd: saldoUsd,
    guia_seguimiento: row.numero_guia || null,
    empresa_envio: row.agencia_envio || null,
    agencia_envio: row.agencia_envio || null,
    created_at: row.created_at || new Date().toISOString(),
    updated_at: row.updated_at || row.created_at || new Date().toISOString(),
  } as OrdenRow;
}

export async function listarOrdenes(
  supabase: SupabaseClient<any>
): Promise<{ data: OrdenRow[]; error: string | null }> {
  try {
    const { data, error } = await supabase
      .from("ordenes")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) return { data: [], error: extraerMensajeSupabase(error) };
    return {
      data: Array.isArray(data) ? data.map(normalizarOrden) : [],
      error: null,
    };
  } catch (err) {
    return { data: [], error: extraerMensajeSupabase(err) };
  }
}

export async function obtenerOrdenPorCodigo(
  supabase: SupabaseClient<any>,
  codigoOId: string
): Promise<{ data: OrdenRow | null; error: string | null }> {
  try {
    const { data, error } = await supabase.rpc("obtener_orden_publica", {
      p_identificador: codigoOId.trim(),
    });
    if (error) return { data: null, error: extraerMensajeSupabase(error) };
    return { data: data ? normalizarOrden(data) : null, error: null };
  } catch (err) {
    return { data: null, error: extraerMensajeSupabase(err) };
  }
}

export interface OrdenBusquedaPublica {
  id: string;
  codigo_orden: string;
  fecha: string;
  updated_at?: string;
  total_usd: number;
  estatus: string;
  cliente_nombre?: string;
}

export async function buscarOrdenesPublicas(
  supabase: SupabaseClient<any>,
  consulta: string
): Promise<{ data: OrdenBusquedaPublica[]; error: string | null }> {
  try {
    const clean = consulta.trim();
    if (!clean) return { data: [], error: null };

    const { data, error } = await supabase.rpc("buscar_ordenes_publicas", {
      p_consulta: clean,
    });
    if (error) return { data: [], error: extraerMensajeSupabase(error) };
    return {
      data: Array.isArray(data) ? (data as OrdenBusquedaPublica[]) : [],
      error: null,
    };
  } catch (err) {
    return { data: [], error: extraerMensajeSupabase(err) };
  }
}

/**
 * Agrupa órdenes en perfiles de cliente para el módulo CRM básico.
 */
export function consolidarClientesCRM(ordenes: OrdenRow[]): ClienteResumenCRM[] {
  const mapa = new Map<string, ClienteResumenCRM>();

  for (const ord of ordenes) {
    const cedula = (ord.cliente_cedula || "").trim();
    const telefono = (ord.cliente_telefono || "").trim();
    const clave = (cedula || telefono || ord.cliente_nombre || ord.id).toLowerCase();

    const total = Number(ord.total_usd || 0);
    const abonado = Number(ord.monto_abonado_usd ?? ord.monto_inicial_usd ?? 0);
    const saldo = Number(ord.saldo_pendiente_usd || 0);

    const existente = mapa.get(clave);
    if (!existente) {
      mapa.set(clave, {
        clave,
        nombre: ord.cliente_nombre || "Cliente",
        cedula: cedula || "S/C",
        telefono: telefono || "S/T",
        totalPedidos: 1,
        totalGastadoUsd: total,
        totalAbonadoUsd: abonado,
        saldoPendienteUsd: saldo,
        ultimoPedidoFecha: ord.created_at,
        ultimoPedidoCodigo: ord.numero,
        estados: [ord.estado],
      });
    } else {
      existente.totalPedidos += 1;
      existente.totalGastadoUsd += total;
      existente.totalAbonadoUsd += abonado;
      existente.saldoPendienteUsd += saldo;
      if (!existente.estados.includes(ord.estado)) {
        existente.estados.push(ord.estado);
      }
      if (new Date(ord.created_at) > new Date(existente.ultimoPedidoFecha)) {
        existente.ultimoPedidoFecha = ord.created_at;
        existente.ultimoPedidoCodigo = ord.numero;
      }
    }
  }

  return Array.from(mapa.values()).sort(
    (a, b) => new Date(b.ultimoPedidoFecha).getTime() - new Date(a.ultimoPedidoFecha).getTime()
  );
}

/**
 * Sube un comprobante de pago al bucket PRIVADO `comprobantes` (nunca al bucket público de productos).
 */
export async function subirComprobantePago(
  supabase: SupabaseClient<any>,
  file: File
): Promise<{ path: string | null; error: string | null }> {
  if (!ALLOWED_RECEIPT_TYPES.includes(file.type)) {
    return { path: null, error: "Solo se permiten comprobantes JPG, PNG, WEBP o PDF." };
  }
  if (file.size > MAX_RECEIPT_BYTES) {
    return { path: null, error: "El comprobante supera el límite máximo de 5 MB." };
  }

  const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
  const cleanName = file.name
    .replace(/\.[^/.]+$/, "")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .toLowerCase()
    .slice(0, 32);
  const filePath = `pagos/${Date.now()}_${cleanName}.${ext}`;

  const { data, error } = await supabase.storage
    .from(COMPROBANTES_BUCKET)
    .upload(filePath, file, {
      contentType: file.type,
      cacheControl: "3600",
      upsert: false,
    });

  if (error) {
    return { path: null, error: extraerMensajeSupabase(error) };
  }

  return { path: data.path, error: null };
}
