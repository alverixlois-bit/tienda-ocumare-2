"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/supabase/auth";
import { sanitizarNumero } from "@/utils/currency";
import { registrarAccionAuditoria } from "@/lib/audit";
import { extraerMensajeSupabase, normalizarProducto } from "@/services/catalog.service";

export interface GuardarProductoPayload {
  id?: string;
  nombre?: string;
  titulo?: string;
  sku?: string;
  prioridad?: number;
  tag_promo?: string;
  caracteristicas?: string;
  modo_uso?: string;
  descripcion?: string | null;
  precio_usd?: string | number;
  precio_base?: string | number;
  stock?: string | number;
  categoria_id?: string | null;
  imagen_url?: string | null;
  imagenes?: string[];
  imagen?: string | null;
  video_url?: string | null;
  en_oferta?: boolean;
  precio_oferta?: string | number | null;
  activo?: boolean;
  unidad_medida?: string;
  tienda_id?: string;
}

export interface ProductoActionResult {
  success: boolean;
  data?: any;
  error?: string;
}

function esUuidValido(valor: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(valor);
}

function revalidarRutas() {
  revalidatePath("/admin");
  revalidatePath("/catalogo");
  revalidatePath("/");
}

/**
 * Crea o actualiza un producto en `public.productos` usando exactamente las columnas reales.
 * Requiere sesión autenticada con rol de vendedor/admin (verificado aquí y en RLS).
 */
export async function guardarProducto(
  payload: GuardarProductoPayload
): Promise<ProductoActionResult> {
  try {
    const admin = await requireAdmin();
    const supabase = await createClient();

    const nombreFinal = (payload.nombre || payload.titulo || "").trim();
    if (!nombreFinal || nombreFinal.length < 2) {
      return { success: false, error: "El nombre del producto debe tener al menos 2 caracteres." };
    }

    const precioNumerico = sanitizarNumero(payload.precio_usd ?? payload.precio_base, -1);
    if (!Number.isFinite(precioNumerico) || precioNumerico < 0) {
      return { success: false, error: "El precio en USD debe ser un número válido mayor o igual a 0." };
    }

    const enOferta = Boolean(payload.en_oferta);
    const precioOfertaNum = enOferta
      ? sanitizarNumero(payload.precio_oferta, -1)
      : null;

    if (enOferta && (precioOfertaNum === null || precioOfertaNum <= 0)) {
      return { success: false, error: "Ingresa un precio de oferta válido mayor a 0." };
    }

    const stockNumerico = Math.max(0, Math.floor(sanitizarNumero(payload.stock, 0)));
    const prioridadNumerica = Math.max(1, Math.min(999, Math.floor(sanitizarNumero(payload.prioridad, 1))));

    const imagenUrl = (payload.imagen_url || payload.imagen || "").trim();
    const imagenesArray = Array.isArray(payload.imagenes)
      ? payload.imagenes.filter((u) => typeof u === "string" && u.trim().length > 0)
      : imagenUrl
      ? [imagenUrl]
      : [];
    const imagenPrincipal = imagenUrl || imagenesArray[0] || null;

    let categoriaId: string | null = null;
    if (payload.categoria_id && typeof payload.categoria_id === "string") {
      const cleanCat = payload.categoria_id.trim();
      if (esUuidValido(cleanCat)) {
        categoriaId = cleanCat;
      }
    }

    const dbPayload = {
      nombre: nombreFinal,
      descripcion: payload.descripcion?.trim() || null,
      sku: payload.sku?.trim() || null,
      prioridad: prioridadNumerica,
      tag_promo: payload.tag_promo?.trim() || null,
      caracteristicas: payload.caracteristicas?.trim() || null,
      modo_uso: payload.modo_uso?.trim() || null,
      precio_usd: Number(precioNumerico.toFixed(2)),
      precio_base: Number(precioNumerico.toFixed(2)),
      stock: stockNumerico,
      categoria_id: categoriaId,
      imagen_url: imagenPrincipal,
      imagenes: imagenesArray.length > 0 ? imagenesArray : imagenPrincipal ? [imagenPrincipal] : [],
      video_url: payload.video_url?.trim() || null,
      en_oferta: enOferta,
      es_oferta: enOferta,
      precio_oferta: precioOfertaNum !== null ? Number(precioOfertaNum.toFixed(2)) : null,
      precio_oferta_usd: precioOfertaNum !== null ? Number(precioOfertaNum.toFixed(2)) : null,
      unidad_medida: payload.unidad_medida?.trim() || "unidad",
      activo: payload.activo ?? true,
      updated_at: new Date().toISOString(),
    };

    const sb = supabase as any;

    if (payload.id) {
      if (!esUuidValido(payload.id)) {
        return { success: false, error: "ID de producto inválido." };
      }

      const { data, error } = await sb
        .from("productos")
        .update(dbPayload)
        .eq("id", payload.id)
        .select("*")
        .single();

      if (error) {
        return {
          success: false,
          error: `No se pudo actualizar en Supabase: ${extraerMensajeSupabase(error)}`,
        };
      }

      await registrarAccionAuditoria({
        email: admin.email,
        accion: "producto_actualizado",
        tabla: "productos",
        registroId: payload.id,
        detalles: { nombre: nombreFinal, precio_usd: dbPayload.precio_usd, stock: stockNumerico },
      });

      revalidarRutas();
      return { success: true, data: normalizarProducto(data) };
    }

    const { data, error } = await sb
      .from("productos")
      .insert([dbPayload])
      .select("*")
      .single();

    if (error) {
      return {
        success: false,
        error: `No se pudo crear en Supabase: ${extraerMensajeSupabase(error)}`,
      };
    }

    await registrarAccionAuditoria({
      email: admin.email,
      accion: "producto_creado",
      tabla: "productos",
      registroId: data?.id,
      detalles: { nombre: nombreFinal, precio_usd: dbPayload.precio_usd, stock: stockNumerico },
    });

    revalidarRutas();
    return { success: true, data: normalizarProducto(data) };
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function toggleEstadoProducto(
  id: string,
  campo: "activo" | "en_oferta",
  valor: boolean
): Promise<ProductoActionResult> {
  try {
    const admin = await requireAdmin();
    if (!esUuidValido(id)) {
      return { success: false, error: "ID de producto inválido." };
    }

    const supabase = await createClient();
    const updateData =
      campo === "activo"
        ? { activo: valor, updated_at: new Date().toISOString() }
        : { en_oferta: valor, es_oferta: valor, updated_at: new Date().toISOString() };

    const { data, error } = await (supabase as any)
      .from("productos")
      .update(updateData)
      .eq("id", id)
      .select("*")
      .single();

    if (error) {
      return { success: false, error: extraerMensajeSupabase(error) };
    }

    await registrarAccionAuditoria({
      email: admin.email,
      accion: `producto_${campo}_${valor}`,
      tabla: "productos",
      registroId: id,
      detalles: { [campo]: valor },
    });

    revalidarRutas();
    return { success: true, data: normalizarProducto(data) };
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function eliminarProducto(
  id: string,
  titulo?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const admin = await requireAdmin();
    if (!esUuidValido(id)) {
      return { success: false, error: "ID de producto inválido." };
    }

    const supabase = await createClient();
    const { error } = await supabase.from("productos").delete().eq("id", id);
    if (error) {
      return { success: false, error: extraerMensajeSupabase(error) };
    }

    await registrarAccionAuditoria({
      email: admin.email,
      accion: "producto_eliminado",
      tabla: "productos",
      registroId: id,
      detalles: { id, nombre: titulo || "Producto" },
    });

    revalidarRutas();
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function actualizarPrioridadProducto(
  id: string,
  prioridad: number
): Promise<{ success: boolean; error?: string }> {
  try {
    await requireAdmin();
    if (!esUuidValido(id)) {
      return { success: false, error: "ID de producto inválido." };
    }

    const supabase = await createClient();
    const { error } = await (supabase as any)
      .from("productos")
      .update({
        prioridad: Math.max(1, Math.min(999, Math.floor(prioridad))),
        updated_at: new Date().toISOString(),
      })
      .eq("id", id);

    if (error) {
      return { success: false, error: extraerMensajeSupabase(error) };
    }

    revalidarRutas();
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function importarProductosMasivoAction(
  productos: Array<{
    nombre: string;
    sku?: string;
    precio_usd: number;
    stock: number;
    categoria_id?: string | null;
    tag_promo?: string;
    descripcion?: string;
    caracteristicas?: string;
    modo_uso?: string;
    imagen_url?: string;
  }>,
  modoDuplicado: "sumar_stock" | "omitir" = "sumar_stock"
): Promise<{ success: boolean; creados: number; actualizados: number; omitidos: number; error?: string }> {
  try {
    const admin = await requireAdmin();
    const supabase = await createClient();
    const sb = supabase as any;

    let creados = 0;
    let actualizados = 0;
    let omitidos = 0;

    const { data: existentes, error: fetchErr } = await sb
      .from("productos")
      .select("id, nombre, sku, stock");

    if (fetchErr) {
      return {
        success: false,
        creados: 0,
        actualizados: 0,
        omitidos: 0,
        error: extraerMensajeSupabase(fetchErr),
      };
    }

    const listaExistente = Array.isArray(existentes) ? existentes : [];

    for (const item of productos) {
      if (!item.nombre || !item.nombre.trim()) continue;
      const nombreNorm = item.nombre.trim().toLowerCase();
      const skuNorm = (item.sku || "").trim().toLowerCase();

      const coincidencia = listaExistente.find((p: any) => {
        const pSku = (p.sku || "").trim().toLowerCase();
        const pNom = (p.nombre || "").trim().toLowerCase();
        return (skuNorm && pSku === skuNorm) || pNom === nombreNorm;
      });

      if (coincidencia) {
        if (modoDuplicado === "omitir") {
          omitidos++;
          continue;
        }
        const nuevoStock =
          Math.max(0, Math.floor(sanitizarNumero(coincidencia.stock, 0))) +
          Math.max(0, Math.floor(sanitizarNumero(item.stock, 0)));

        const { error: updErr } = await sb
          .from("productos")
          .update({ stock: nuevoStock, updated_at: new Date().toISOString() })
          .eq("id", coincidencia.id);

        if (!updErr) actualizados++;
      } else {
        const res = await guardarProducto({
          nombre: item.nombre,
          sku: item.sku,
          precio_usd: item.precio_usd,
          stock: item.stock,
          categoria_id: item.categoria_id,
          tag_promo: item.tag_promo,
          descripcion: item.descripcion,
          caracteristicas: item.caracteristicas,
          modo_uso: item.modo_uso,
          imagen_url: item.imagen_url,
          activo: true,
        });
        if (res.success) creados++;
      }
    }

    await registrarAccionAuditoria({
      email: admin.email,
      accion: "importacion_masiva_productos",
      tabla: "productos",
      detalles: { total: productos.length, creados, actualizados, omitidos, modoDuplicado },
    });

    revalidarRutas();
    return { success: true, creados, actualizados, omitidos };
  } catch (err: unknown) {
    return {
      success: false,
      creados: 0,
      actualizados: 0,
      omitidos: 0,
      error: extraerMensajeSupabase(err),
    };
  }
}
