/**
 * Servicio compartido de Catálogo (Web Comprador, Web Admin y futura App Móvil).
 * Sin dependencias de Next.js: recibe cualquier instancia de SupabaseClient.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ProductoRow, CategoriaRow } from "@/types/database.types";

export const PRODUCTOS_BUCKET = "productos";
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB
export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
export const ALLOWED_VIDEO_TYPES = ["video/mp4", "video/webm"];

export interface ProductDbPayload {
  nombre: string;
  descripcion: string | null;
  sku: string | null;
  prioridad: number;
  tag_promo: string | null;
  caracteristicas: string | null;
  modo_uso: string | null;
  precio_usd: number;
  precio_base: number;
  stock: number;
  categoria_id: string | null;
  imagen_url: string | null;
  imagenes: string[];
  video_url: string | null;
  en_oferta: boolean;
  es_oferta: boolean;
  precio_oferta: number | null;
  precio_oferta_usd: number | null;
  unidad_medida: string;
  activo: boolean;
  updated_at: string;
}

export function extraerMensajeSupabase(err: unknown): string {
  if (!err) return "Error desconocido";
  if (typeof err === "string") return err;
  if (err instanceof Error) return err.message;
  if (typeof err === "object") {
    const obj = err as Record<string, any>;
    const msg = obj.message || obj.error_description || obj.error;
    const code = obj.code ? ` [${obj.code}]` : "";
    const hint = obj.hint ? ` — ${obj.hint}` : "";
    if (msg) return `${msg}${code}${hint}`;
  }
  return String(err);
}

/**
 * Normaliza una fila real de `public.productos` al contrato usado por UI.
 */
export function normalizarProducto(row: any): ProductoRow {
  const precioNum = Number(row.precio_usd ?? row.precio_base ?? 0);
  const ofertaNum =
    row.precio_oferta_usd ?? row.precio_oferta ?? null;
  const imgPrincipal =
    typeof row.imagen_url === "string" && row.imagen_url.trim().length > 0
      ? row.imagen_url.trim()
      : Array.isArray(row.imagenes) && row.imagenes[0]
      ? String(row.imagenes[0]).trim()
      : "";

  return {
    ...row,
    id: String(row.id),
    tienda_id: row.tienda_id || "",
    titulo: row.nombre || row.titulo || "Producto",
    nombre: row.nombre || row.titulo || "Producto",
    precio_usd: precioNum,
    precio_base: precioNum.toFixed(2),
    moneda_base: "USD",
    permite_decimales: false,
    unidad_medida: row.unidad_medida || "unidad",
    stock: String(row.stock ?? 0),
    activo: Boolean(row.activo ?? true),
    imagen_url: imgPrincipal || null,
    imagenes: Array.isArray(row.imagenes)
      ? row.imagenes.filter((u: unknown) => typeof u === "string" && u.trim().length > 0)
      : imgPrincipal
      ? [imgPrincipal]
      : [],
    en_oferta: Boolean(row.en_oferta ?? row.es_oferta ?? false),
    precio_oferta: ofertaNum !== null && ofertaNum !== "" ? String(ofertaNum) : null,
  } as ProductoRow;
}

export async function listarProductos(
  supabase: SupabaseClient<any>,
  options: { soloActivos?: boolean } = {}
): Promise<{ data: ProductoRow[]; error: string | null }> {
  try {
    let query = supabase
      .from("productos")
      .select("*")
      .order("prioridad", { ascending: true })
      .order("created_at", { ascending: false });

    if (options.soloActivos) {
      query = query.eq("activo", true);
    }

    const { data, error } = await query;
    if (error) return { data: [], error: extraerMensajeSupabase(error) };
    return {
      data: Array.isArray(data) ? data.map(normalizarProducto) : [],
      error: null,
    };
  } catch (err) {
    return { data: [], error: extraerMensajeSupabase(err) };
  }
}

export async function listarCategorias(
  supabase: SupabaseClient<any>,
  options: { soloActivas?: boolean } = {}
): Promise<{ data: CategoriaRow[]; error: string | null }> {
  try {
    let query = supabase
      .from("categorias")
      .select("*")
      .order("orden", { ascending: true })
      .order("nombre", { ascending: true });

    if (options.soloActivas) {
      query = query.eq("activo", true);
    }

    const { data, error } = await query;
    if (error) return { data: [], error: extraerMensajeSupabase(error) };
    return {
      data: Array.isArray(data)
        ? data.map((c: any) => ({
            ...c,
            orden: Number(c.orden ?? c.posicion ?? 0),
          }))
        : [],
      error: null,
    };
  } catch (err) {
    return { data: [], error: extraerMensajeSupabase(err) };
  }
}

/**
 * Valida archivo antes de subirlo a Supabase Storage.
 */
export function validarArchivoMultimedia(
  file: File,
  tipo: "imagen" | "video"
): string | null {
  const maxBytes = tipo === "imagen" ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
  const allowed = tipo === "imagen" ? ALLOWED_IMAGE_TYPES : ALLOWED_VIDEO_TYPES;

  if (!allowed.includes(file.type)) {
    return tipo === "imagen"
      ? "Formato no permitido. Usa JPG, PNG, WEBP o GIF."
      : "Formato no permitido. Usa MP4 o WebM.";
  }

  if (file.size > maxBytes) {
    return tipo === "imagen"
      ? "La imagen supera el límite de 5 MB."
      : "El video supera el límite de 50 MB.";
  }

  return null;
}

/**
 * Sube imagen o video al bucket público `productos` (solo permitido para admins por RLS).
 * Carpeta corregida: `imagenes/` y `videos/`.
 */
export async function subirMultimediaProducto(
  supabase: SupabaseClient<any>,
  file: File,
  tipo: "imagen" | "video"
): Promise<{ url: string | null; path: string | null; error: string | null }> {
  const validationError = validarArchivoMultimedia(file, tipo);
  if (validationError) {
    return { url: null, path: null, error: validationError };
  }

  const ext = (file.name.split(".").pop() || (tipo === "imagen" ? "jpg" : "mp4"))
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  const cleanBase = file.name
    .substring(0, file.name.lastIndexOf(".") > 0 ? file.name.lastIndexOf(".") : file.name.length)
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .toLowerCase()
    .slice(0, 40);

  const folder = tipo === "imagen" ? "imagenes" : "videos";
  const filePath = `${folder}/${Date.now()}_${cleanBase}.${ext}`;

  const { data, error } = await supabase.storage
    .from(PRODUCTOS_BUCKET)
    .upload(filePath, file, {
      cacheControl: "3600",
      contentType: file.type,
      upsert: false,
    });

  if (error) {
    return { url: null, path: null, error: extraerMensajeSupabase(error) };
  }

  const { data: pubData } = supabase.storage
    .from(PRODUCTOS_BUCKET)
    .getPublicUrl(data.path);

  if (!pubData?.publicUrl) {
    return {
      url: null,
      path: data.path,
      error: "El archivo se subió pero no se pudo obtener la URL pública.",
    };
  }

  return { url: pubData.publicUrl, path: data.path, error: null };
}
