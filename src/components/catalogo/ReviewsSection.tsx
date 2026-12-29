"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Star, MessageSquarePlus, Send, CheckCircle2, AlertCircle, MapPin } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useRealtimeStore } from "@/hooks/useRealtimeStore";

interface ResenaReal {
  id: string;
  nombre_cliente: string;
  ciudad: string | null;
  calificacion: number;
  comentario: string;
  created_at: string;
}

export function ReviewsSection() {
  const [resenas, setResenas] = useState<ResenaReal[]>([]);
  const [loading, setLoading] = useState(true);
  const [mostrarForm, setMostrarForm] = useState(false);

  const [nombre, setNombre] = useState("");
  const [ciudad, setCiudad] = useState("");
  const [ordenCodigo, setOrdenCodigo] = useState("");
  const [calificacion, setCalificacion] = useState(5);
  const [comentario, setComentario] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [errorForm, setErrorForm] = useState<string | null>(null);
  const [exitoForm, setExitoForm] = useState<string | null>(null);

  const cargarResenas = useCallback(async () => {
    const supabase = createClient();
    const { data, error } = await (supabase as any)
      .from("resenas")
      .select("id, nombre_cliente, ciudad, calificacion, comentario, created_at")
      .eq("aprobada", true)
      .order("created_at", { ascending: false })
      .limit(12);

    if (!error && Array.isArray(data)) {
      setResenas(data);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    cargarResenas();
  }, [cargarResenas]);

  useRealtimeStore("storefront-resenas-realtime", [
    { table: "resenas", onChange: () => { cargarResenas(); } },
  ]);

  async function handleEnviar(e: React.FormEvent) {
    e.preventDefault();
    setErrorForm(null);
    setExitoForm(null);

    if (nombre.trim().length < 2) {
      setErrorForm("Ingresa tu nombre (mínimo 2 caracteres).");
      return;
    }
    if (comentario.trim().length < 5) {
      setErrorForm("Cuéntanos un poco más en tu comentario (mínimo 5 caracteres).");
      return;
    }

    setEnviando(true);
    try {
      const supabase = createClient();
      const { error } = await (supabase as any).from("resenas").insert({
        nombre_cliente: nombre.trim(),
        ciudad: ciudad.trim() || null,
        calificacion,
        comentario: comentario.trim(),
        orden_codigo: ordenCodigo.trim() || null,
        aprobada: false,
      });

      if (error) throw error;

      setExitoForm(
        "¡Gracias por tu opinión! Fue enviada y será publicada tras ser verificada por la tienda."
      );
      setNombre("");
      setCiudad("");
      setOrdenCodigo("");
      setCalificacion(5);
      setComentario("");
      setMostrarForm(false);
    } catch (err: any) {
      setErrorForm(err?.message || "No se pudo enviar tu opinión. Intenta de nuevo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section className="mt-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-amber-500/15 flex items-center justify-center">
            <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
          </div>
          <div>
            <h2 className="font-display font-extrabold text-base text-slate-900 dark:text-slate-100">
              Opiniones Verificadas
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Comentarios reales de compradores en nuestra tienda
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setMostrarForm((v) => !v);
            setErrorForm(null);
            setExitoForm(null);
          }}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-slate-900 hover:bg-stone-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-[#064E3B] dark:text-[#84CC16] shadow-xs transition-colors"
        >
          <MessageSquarePlus className="w-4 h-4" />
          <span>{mostrarForm ? "Cerrar formulario" : "Escribir opinión"}</span>
        </button>
      </div>

      {exitoForm && (
        <div className="mb-4 p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>{exitoForm}</span>
        </div>
      )}

      {mostrarForm && (
        <form
          onSubmit={handleEnviar}
          className="mb-6 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4"
        >
          <h3 className="font-display font-bold text-sm text-slate-900 dark:text-white">
            Comparte tu experiencia de compra
          </h3>

          {errorForm && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorForm}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Tu nombre *"
              className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-stone-50 text-sm outline-none focus:border-[#064E3B]"
            />
            <input
              type="text"
              value={ciudad}
              onChange={(e) => setCiudad(e.target.value)}
              placeholder="Ciudad (opcional)"
              className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-stone-50 text-sm outline-none focus:border-[#064E3B]"
            />
            <input
              type="text"
              value={ordenCodigo}
              onChange={(e) => setOrdenCodigo(e.target.value)}
              placeholder="Código de orden (opcional)"
              className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-stone-50 text-sm outline-none focus:border-[#064E3B]"
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-600">Calificación:</span>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setCalificacion(n)}
                  className="p-1"
                  aria-label={`${n} estrellas`}
                >
                  <Star
                    className={`w-5 h-5 ${
                      n <= calificacion
                        ? "text-amber-400 fill-amber-400"
                        : "text-slate-300"
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>

          <textarea
            rows={3}
            required
            value={comentario}
            onChange={(e) => setComentario(e.target.value)}
            placeholder="¿Qué te pareció el producto, el pago y la entrega? *"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-stone-50 text-sm outline-none focus:border-[#064E3B]"
          />

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={enviando}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#064E3B] hover:bg-[#043E2F] text-[#84CC16] font-bold text-xs disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{enviando ? "Enviando..." : "Enviar opinión"}</span>
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-32 rounded-2xl bg-slate-200 animate-pulse" />
          ))}
        </div>
      ) : resenas.length === 0 ? (
        <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-200 dark:border-slate-800 text-center">
          <Star className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            Aún no hay opiniones publicadas
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Si ya realizaste un encargo, comparte tu experiencia real con el botón &ldquo;Escribir opinión&rdquo;.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {resenas.map((r) => (
            <div
              key={r.id}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm flex flex-col justify-between gap-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-center gap-0.5">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star
                      key={i}
                      className={`w-3.5 h-3.5 ${
                        i < r.calificacion
                          ? "text-amber-400 fill-amber-400"
                          : "text-slate-200 dark:text-slate-700 fill-slate-200 dark:fill-slate-700"
                      }`}
                    />
                  ))}
                </div>
                <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                  &ldquo;{r.comentario}&rdquo;
                </p>
              </div>
              <div className="flex items-center gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="w-8 h-8 rounded-full bg-[#064E3B] text-[#84CC16] text-xs font-black flex items-center justify-center shrink-0">
                  {r.nombre_cliente.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-bold text-slate-900 dark:text-white block truncate">
                    {r.nombre_cliente}
                  </span>
                  {r.ciudad && (
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <MapPin className="w-3 h-3" />
                      {r.ciudad}
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
