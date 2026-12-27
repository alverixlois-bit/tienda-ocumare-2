"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/supabase/auth";
import { CategoriaRow } from "@/types/database.types";
import { registrarAccionAuditoria } from "@/lib/audit";
import { extraerMensajeSupabase } from "@/services/catalog.service";

export type CategoriaActionResponse = {
  success: boolean;
  categoria?: CategoriaRow;
  error?: string;
};

function generarSlug(nombre: string): string {
  return (nombre || "")
    .toLowerCase()
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function revalidar() {
  revalidatePath("/admin");
  revalidatePath("/catalogo");
  revalidatePath("/");
}

export async function obtenerCategorias(soloActivas: boolean = false): Promise<CategoriaRow[]> {
  try {
    const supabase = await createClient();
    let query = supabase
      .from("categorias")
      .select("*")
      .order("orden", { ascending: true })
      .order("nombre", { ascending: true });

    if (soloActivas) {
      query = query.eq("activo", true);
    }

    const { data, error } = await query;
    if (error || !Array.isArray(data)) return [];

    return data.map((c: any) => ({
      ...c,
      orden: Number(c.orden ?? c.posicion ?? 0),
    })) as CategoriaRow[];
  } catch {
    return [];
  }
}

export async function crearCategoria(formData: FormData): Promise<CategoriaActionResponse> {
  try {
    const admin = await requireAdmin();
    const nombre = formData.get("nombre")?.toString().trim();
    const descripcion = formData.get("descripcion")?.toString().trim() || null;
    const ordenNum = parseInt(formData.get("orden")?.toString() || "0", 10);
    const finalOrden = Number.isNaN(ordenNum) ? 0 : ordenNum;

    if (!nombre) {
      return { success: false, error: "El nombre de la categoría es obligatorio." };
    }

    const slug = generarSlug(nombre);
    const supabase = await createClient();

    const { data, error } = await (supabase as any)
      .from("categorias")
      .insert({
        nombre,
        slug,
        descripcion,
        activo: true,
        orden: finalOrden,
        posicion: finalOrden,
      })
      .select("*")
      .single();

    if (error) {
      return { success: false, error: extraerMensajeSupabase(error) };
    }

    await registrarAccionAuditoria({
      email: admin.email,
      accion: "categoria_creada",
      tabla: "categorias",
      registroId: data?.id,
      detalles: { nombre, slug, orden: finalOrden },
    });

    revalidar();
    return { success: true, categoria: data as CategoriaRow };
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function actualizarCategoria(
  id: string,
  formData: FormData
): Promise<CategoriaActionResponse> {
  try {
    const admin = await requireAdmin();
    const nombre = formData.get("nombre")?.toString().trim();
    const descripcion = formData.get("descripcion")?.toString().trim() || null;
    const ordenStr = formData.get("orden")?.toString();
    const orden = ordenStr !== undefined ? parseInt(ordenStr, 10) : undefined;
    const activoVal = formData.get("activo");
    const activo = activoVal !== null ? activoVal === "true" || activoVal === "on" : undefined;

    if (!nombre) {
      return { success: false, error: "El nombre de la categoría es obligatorio." };
    }

    const slug = generarSlug(nombre);
    const updates: Record<string, any> = {
      nombre,
      slug,
      descripcion,
      updated_at: new Date().toISOString(),
    };
    if (orden !== undefined && !Number.isNaN(orden)) {
      updates.orden = orden;
      updates.posicion = orden;
    }
    if (activo !== undefined) {
      updates.activo = activo;
    }

    const supabase = await createClient();
    const { data, error } = await (supabase as any)
      .from("categorias")
      .update(updates)
      .eq("id", id)
      .select("*")
      .single();

    if (error) {
      return { success: false, error: extraerMensajeSupabase(error) };
    }

    await registrarAccionAuditoria({
      email: admin.email,
      accion: "categoria_actualizada",
      tabla: "categorias",
      registroId: id,
      detalles: { nombre, slug, orden, activo },
    });

    revalidar();
    return { success: true, categoria: data as CategoriaRow };
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function toggleEstadoCategoria(
  id: string,
  activo: boolean
): Promise<CategoriaActionResponse> {
  try {
    const admin = await requireAdmin();
    const supabase = await createClient();

    const { data, error } = await (supabase as any)
      .from("categorias")
      .update({ activo, updated_at: new Date().toISOString() })
      .eq("id", id)
      .select("*")
      .single();

    if (error) {
      return { success: false, error: extraerMensajeSupabase(error) };
    }

    await registrarAccionAuditoria({
      email: admin.email,
      accion: activo ? "categoria_activada" : "categoria_desactivada",
      tabla: "categorias",
      registroId: id,
      detalles: { activo },
    });

    revalidar();
    return { success: true, categoria: data as CategoriaRow };
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}

export async function eliminarCategoria(
  id: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const admin = await requireAdmin();
    const supabase = await createClient();

    const { error } = await supabase.from("categorias").delete().eq("id", id);
    if (error) {
      return { success: false, error: extraerMensajeSupabase(error) };
    }

    await registrarAccionAuditoria({
      email: admin.email,
      accion: "categoria_eliminada",
      tabla: "categorias",
      registroId: id,
      detalles: { id },
    });

    revalidar();
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: extraerMensajeSupabase(err) };
  }
}
