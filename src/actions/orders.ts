"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/supabase/auth";
import { registrarAccionAuditoria } from "@/lib/audit";
import { extraerMensajeSupabase } from "@/services/catalog.service";

export interface ItemPedidoInput {
  productoId: string;
  titulo: string;
  unidadMedida?: string;
  precioUsd: string | number;
  cantidad: number;
}

export interface CrearPedidoParams {
  nombre: string;
  cedula: string;
  telefono: string;
  direccion: string;
  metodoEntrega: "zoom" | "mrw" | "tealca" | "personal";
  referenciaPago?: string | null;
  comprobanteUrl?: string | null;
  notas?: string | null;
  subtotalUSD: number;
  subtotalVES: number;
  abonoUSD: number;
  abonoVES: number;
  saldoPendienteUSD: number;
  saldoPendienteVES: number;
  tasaBcv: number;
  items: ItemPedidoInput[];
  tipoEntrega?: "nacional" | "personal";
  puntoEntregaId?: string | null;
  puntoEntregaNombre?: string | null;
  fechaEntrega?: string | null;
  horaEntrega?: string | null;
  metodoPagoSitio?: string | null;
  denominacionBillete?: string | null;
  tipoPago?: "abono_50" | "total_100";
  pinEntrega?: string | null;
}

export interface CrearPedidoResponse {
  success: boolean;
  pedidoId?: string;
  numeroOrden?: string;
  pinEntrega?: string;
  error?: string;
}

function esUuidValido(valor: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(valor);
}

function revalidarRutas() {
  revalidatePath("/admin");
  revalidatePath("/catalogo");
  revalidatePath("/");
  revalidatePath("/pedido");
}

/**
 * Registra un pedido usando las columnas reales de `public.ordenes`.
 * Público para compradores (validado por entrada y por RLS).
 */
export async function crearPedidoAction(
  params: CrearPedidoParams
): Promise<CrearPedidoResponse> {
  try {
    if (!params.nombre?.trim() || params.nombre.trim().length < 2) {
      return { success: false, error: "Ingresa tu nombre completo." };
    }
    if (!params.telefono?.trim() || params.telefono.trim().length < 6) {
      return { success: false, error: "Ingresa un número de teléfono válido." };
    }
    if (!params.cedula?.trim() || params.cedula.trim().length < 5) {
      return { success: false, error: "Ingresa tu cédula o RIF." };
    }

    const supabase = await createClient();
    const sb = supabase as any;

    const randomDigits = Math.floor(100000 + Math.random() * 900000);
    const numeroOrden = `ORD-${randomDigits}`;
    const pinGenerado = String(Math.floor(1000 + Math.random() * 9000));
    const modalidadDb = params.tipoPago === "total_100" ? "100_porciento" : "50_porciento";
    const tipoEntregaDb =
      params.tipoEntrega === "personal" || params.metodoEntrega === "personal"
        ? "entrega_personal"
        : "agencia_nacional";

    const totalUsd = Math.max(0, Number(params.subtotalUSD) || 0);
    const abonadoUsd = Math.max(0, Number(params.abonoUSD) || 0);
    const saldoUsd = Math.max(0, Number(params.saldoPendienteUSD) || totalUsd - abonadoUsd);
    const tasa = Math.max(0, Number(params.tasaBcv) || 0);

    const ordenPayload = {
      codigo_orden: numeroOrden,
      cliente_nombre: params.nombre.trim(),
      cliente_cedula: params.cedula.trim(),
      cliente_telefono: params.telefono.trim(),
      items: Array.isArray(params.items) ? params.items : [],
      total_usd: Number(totalUsd.toFixed(2)),
      total_ves: Number((totalUsd * tasa).toFixed(2)),
      tasa_bcv: Number(tasa.toFixed(4)),
      modalidad_pago: modalidadDb,
      monto_abonado_usd: Number(abonadoUsd.toFixed(2)),
      saldo_pendiente_usd: Number(saldoUsd.toFixed(2)),
      metodo_pago_abono: params.metodoPagoSitio || "pago_movil",
      referencia_pago: params.referenciaPago?.trim() || null,
      capture_pago_url: params.comprobanteUrl || null,
      tipo_entrega: tipoEntregaDb,
      agencia_envio:
        tipoEntregaDb === "entrega_personal"
          ? params.puntoEntregaNombre || "Entrega Personal"
          : `${params.metodoEntrega.toUpperCase()} - ${params.direccion.trim()}`,
      punto_entrega_id:
        params.puntoEntregaId && esUuidValido(params.puntoEntregaId)
          ? params.puntoEntregaId
          : null,
      entrega_fecha: params.fechaEntrega || null,
      entrega_hora: params.horaEntrega || null,
      metodo_saldo_sitio: params.metodoPagoSitio || null,
      denominacion_billete: params.denominacionBillete || null,
      pin_entrega: pinGenerado,
      estatus: params.referenciaPago || params.comprobanteUrl ? "pendiente_validar" : "pendiente_abono",
    };

    const { error } = await sb.from("ordenes").insert([ordenPayload]);
    if (error) {
      return {
        success: false,
        error: `No se pudo registrar el pedido: ${extraerMensajeSupabase(error)}`,
      };
    }

    revalidarRutas();
    revalidatePath(`/pedido/${numeroOrden}`);

    return {
      success: true,
      pedidoId: numeroOrden,
      numeroOrden,
      pinEntrega: pinGenerado,
    };
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function actualizarEstadoOrdenAction(
  ordenId: string,
  nuevoEstado: string,
  adminAlias?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const admin = await requireAdmin();
    const supabase = await createClient();
    const sb = supabase as any;

    const filter = esUuidValido(ordenId)
      ? sb.from("ordenes").update({ estatus: nuevoEstado, updated_at: new Date().toISOString() }).eq("id", ordenId)
      : sb.from("ordenes").update({ estatus: nuevoEstado, updated_at: new Date().toISOString() }).eq("codigo_orden", ordenId);

    const { error } = await filter;
    if (error) {
      return { success: false, error: extraerMensajeSupabase(error) };
    }

    await registrarAccionAuditoria({
      email: admin.email,
      accion: "actualizar_estado_orden",
      tabla: "ordenes",
      registroId: ordenId,
      detalles: { nuevoEstado, adminAlias: adminAlias || admin.alias },
    });

    revalidarRutas();
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function asignarGuiaEnvioAction(
  ordenId: string,
  empresa: string,
  guia: string,
  adminAlias?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const admin = await requireAdmin();
    const supabase = await createClient();
    const sb = supabase as any;

    const update = {
      agencia_envio: empresa.trim(),
      numero_guia: guia.trim(),
      estatus: "despachado",
      updated_at: new Date().toISOString(),
    };

    const { error } = esUuidValido(ordenId)
      ? await sb.from("ordenes").update(update).eq("id", ordenId)
      : await sb.from("ordenes").update(update).eq("codigo_orden", ordenId);

    if (error) return { success: false, error: extraerMensajeSupabase(error) };

    await registrarAccionAuditoria({
      email: admin.email,
      accion: "asignar_guia_envio",
      tabla: "ordenes",
      registroId: ordenId,
      detalles: { empresa, guia, adminAlias: adminAlias || admin.alias },
    });

    revalidarRutas();
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function validarPinEntregaAction(
  ordenId: string,
  pinIngresado: string,
  adminAlias?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const admin = await requireAdmin();
    const supabase = await createClient();
    const sb = supabase as any;

    const { data: orden, error: readErr } = esUuidValido(ordenId)
      ? await sb.from("ordenes").select("id, pin_entrega, cliente_nombre").eq("id", ordenId).maybeSingle()
      : await sb.from("ordenes").select("id, pin_entrega, cliente_nombre").eq("codigo_orden", ordenId).maybeSingle();

    if (readErr || !orden) {
      return { success: false, error: "Orden no encontrada." };
    }

    if (orden.pin_entrega && String(orden.pin_entrega).trim() !== String(pinIngresado).trim()) {
      return { success: false, error: "PIN incorrecto. Verifica el código de 4 dígitos del cliente." };
    }

    const { error } = await sb
      .from("ordenes")
      .update({ estatus: "entregado", saldo_pendiente_usd: 0, updated_at: new Date().toISOString() })
      .eq("id", orden.id);

    if (error) return { success: false, error: extraerMensajeSupabase(error) };

    await registrarAccionAuditoria({
      email: admin.email,
      accion: "validar_pin_entrega_completada",
      tabla: "ordenes",
      registroId: orden.id,
      detalles: { adminAlias: adminAlias || admin.alias, cliente: orden.cliente_nombre },
    });

    revalidarRutas();
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function obtenerUrlComprobanteAction(
  pathOrUrl: string | null | undefined
): Promise<{ url: string | null; isPdf?: boolean; error?: string }> {
  try {
    await requireAdmin();
    const raw = (pathOrUrl || "").trim();
    if (!raw) {
      return { url: null, error: "No hay comprobante adjunto en esta orden." };
    }

    // Si es una URL externa (no del bucket privado comprobantes), devolverla directamente
    if (/^https?:\/\//i.test(raw) && !raw.includes("/comprobantes/")) {
      return { url: raw, isPdf: /\.pdf($|\?)/i.test(raw) };
    }

    let cleanPath = raw;
    const matchBucket = raw.match(/\/comprobantes\/([^?]+)/i);
    if (matchBucket && matchBucket[1]) {
      cleanPath = decodeURIComponent(matchBucket[1]);
    } else if (cleanPath.startsWith("comprobantes/")) {
      cleanPath = cleanPath.slice("comprobantes/".length);
    }

    const supabase = await createClient();
    const { data, error } = await supabase.storage
      .from("comprobantes")
      .createSignedUrl(cleanPath, 3600);

    if (error || !data?.signedUrl) {
      return {
        url: null,
        error: error
          ? extraerMensajeSupabase(error)
          : "No se pudo generar la URL firmada del comprobante.",
      };
    }

    return {
      url: data.signedUrl,
      isPdf: /\.pdf($|\?)/i.test(cleanPath),
    };
  } catch (err: unknown) {
    return { url: null, error: extraerMensajeSupabase(err) };
  }
}

export async function enviarMensajeChatAction({
  ordenId,
  remitente,
  mensaje,
  archivoUrl,
  tipoArchivo,
  adminAlias = "Asesor",
}: {
  ordenId: string;
  remitente: "cliente" | "admin";
  mensaje?: string;
  archivoUrl?: string;
  tipoArchivo?: "imagen" | "video" | "documento";
  adminAlias?: string;
}): Promise<{ success: boolean; data?: any; error?: string }> {
  try {
    const supabase = await createClient();
    const sb = supabase as any;

    if (remitente === "admin") {
      await requireAdmin();
    }

    let resolvedOrdenUuid = esUuidValido(ordenId) ? ordenId : null;
    if (!resolvedOrdenUuid && ordenId?.trim()) {
      const { data: ordData } = await sb
        .from("ordenes")
        .select("id")
        .eq("codigo_orden", ordenId.trim())
        .maybeSingle();
      if (ordData?.id) resolvedOrdenUuid = ordData.id;
    }

    if (!resolvedOrdenUuid) {
      return { success: false, error: "Orden no válida para asociar el mensaje." };
    }

    const { data, error } = await sb
      .from("chat_mensajes")
      .insert([
        {
          canal_tipo: "cliente_p2p",
          orden_id: resolvedOrdenUuid,
          emisor_tipo: remitente,
          contenido: mensaje?.trim() || null,
          adjunto_url: archivoUrl || null,
          adjunto_tipo: tipoArchivo || null,
          atendido_por_alias: remitente === "admin" ? adminAlias : null,
        },
      ])
      .select("*")
      .single();

    if (error) return { success: false, error: extraerMensajeSupabase(error) };

    revalidatePath(`/pedido/${ordenId}`);
    revalidatePath("/admin");
    return { success: true, data };
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function adjuntarComprobanteClienteAction(
  ordenId: string,
  capturePath: string
): Promise<{ success: boolean; error?: string }> {
  try {
    if (!esUuidValido(ordenId)) {
      return { success: false, error: "Identificador de orden inválido." };
    }
    const cleanPath = capturePath.trim();
    if (!cleanPath) {
      return { success: false, error: "Ruta de comprobante inválida." };
    }

    const supabase = await createClient();
    const sb = supabase as any;

    const { data: okRpc, error: updErr } = await sb.rpc("adjuntar_comprobante_orden_publica", {
      p_orden_id: ordenId,
      p_capture_path: cleanPath,
    });

    if (updErr) return { success: false, error: extraerMensajeSupabase(updErr) };
    if (!okRpc) {
      return {
        success: false,
        error: "No se pudo actualizar el comprobante (la orden ya fue verificada o no existe).",
      };
    }

    await sb.from("chat_mensajes").insert([
      {
        canal_tipo: "cliente_p2p",
        orden_id: ordenId,
        emisor_tipo: "cliente",
        contenido: "📸 Adjunté un comprobante de pago para su verificación.",
      },
    ]);

    revalidatePath(`/pedido/${ordenId}`);
    revalidatePath("/admin");
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function registrarMovimientoCajaAction(params: {
  tipo: "ingreso" | "egreso";
  montoUsd: number;
  montoVes: number;
  metodoPago: string;
  concepto: string;
  categoria?: string;
  ordenId?: string;
  creadoPor?: string;
  tasaBcvAplicada?: number;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const admin = await requireAdmin();
    const supabase = await createClient();
    const sb = supabase as any;

    const { error } = await sb.from("finanzas_movimientos").insert([
      {
        tipo: params.tipo,
        categoria: params.categoria || "general",
        concepto: params.concepto.trim(),
        monto_usd: Number(params.montoUsd) || 0,
        monto_ves: Number(params.montoVes) || 0,
        tasa_bcv_aplicada: Number(params.tasaBcvAplicada) || 0,
        metodo_pago: params.metodoPago,
        orden_id: params.ordenId && esUuidValido(params.ordenId) ? params.ordenId : null,
        admin_id: admin.userId,
      },
    ]);

    if (error) return { success: false, error: extraerMensajeSupabase(error) };

    await registrarAccionAuditoria({
      email: admin.email,
      accion: `registro_caja_${params.tipo}`,
      tabla: "finanzas_movimientos",
      detalles: params,
    });

    revalidarRutas();
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function guardarPuntoEntregaAction(params: {
  id?: string;
  nombre: string;
  direccion: string;
  referencia?: string;
  horario?: string;
  activo?: boolean;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const admin = await requireAdmin();
    const supabase = await createClient();
    const sb = supabase as any;

    const payload = {
      nombre: params.nombre.trim(),
      direccion_referencia: `${params.direccion.trim()}${params.referencia ? ` (${params.referencia.trim()})` : ""}`,
      horario_disponible: params.horario?.trim() || null,
      activo: params.activo ?? true,
      updated_at: new Date().toISOString(),
    };

    const { error } = params.id
      ? await sb.from("puntos_entrega").update(payload).eq("id", params.id)
      : await sb.from("puntos_entrega").insert([payload]);

    if (error) return { success: false, error: extraerMensajeSupabase(error) };

    await registrarAccionAuditoria({
      email: admin.email,
      accion: params.id ? "actualizar_punto_entrega" : "crear_punto_entrega",
      tabla: "puntos_entrega",
      detalles: params,
    });

    revalidarRutas();
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function eliminarPuntoEntregaAction(
  id: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const admin = await requireAdmin();
    const supabase = await createClient();
    const { error } = await (supabase as any).from("puntos_entrega").delete().eq("id", id);
    if (error) return { success: false, error: extraerMensajeSupabase(error) };

    await registrarAccionAuditoria({
      email: admin.email,
      accion: "eliminar_punto_entrega",
      tabla: "puntos_entrega",
      registroId: id,
      detalles: { id },
    });

    revalidarRutas();
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function actualizarPresenciaAdminAction(
  alias: string,
  enLinea: boolean
): Promise<{ success: boolean; error?: string }> {
  try {
    const admin = await requireAdmin();
    const supabase = await createClient();
    await (supabase as any)
      .from("perfiles_admin")
      .update({ en_linea: enLinea, ultima_conexion: new Date().toISOString() })
      .eq("id", admin.userId);

    revalidatePath("/admin");
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}
