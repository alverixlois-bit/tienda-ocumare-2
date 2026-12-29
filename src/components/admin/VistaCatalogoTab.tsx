"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Palette,
  LayoutTemplate,
  Type,
  Sparkles,
  CalendarClock,
  Image as ImageIcon,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  Copy,
  Trash2,
  Plus,
  Save,
  Send,
  RotateCcw,
  Undo2,
  History,
  Upload,
  Loader2,
  Video,
  CheckCircle2,
  Layers,
  Sun,
  Moon,
} from "lucide-react";
import type {
  StorefrontConfig,
  StorefrontHistoryEntry,
  StorefrontPresetId,
  StorefrontSchedule,
  StorefrontSection,
  StorefrontTrustCard,
} from "@/types/storefront-config";
import {
  DEFAULT_STOREFRONT_CONFIG,
  STOREFRONT_PRESETS,
  evaluarSchedule,
  normalizarStorefrontConfig,
  sanitizarUrlMedia,
  extraerEmbedVideo,
} from "@/lib/storefront-config";
import {
  obtenerConfiguracionTienda,
  guardarBorradorVistaCatalogoAction,
  publicarVistaCatalogoAction,
  restaurarDefectoVistaCatalogoAction,
} from "@/actions/config";
import { createClient } from "@/lib/supabase/client";

interface VistaCatalogoTabProps {
  showToast: (msg: string, type: "success" | "error" | "info") => void;
}

type EditorSubTab = "secciones" | "textos" | "colores" | "media" | "animaciones" | "historial";

const DIAS_SEMANA = [
  { val: 0, label: "Dom" },
  { val: 1, label: "Lun" },
  { val: 2, label: "Mar" },
  { val: 3, label: "Mié" },
  { val: 4, label: "Jue" },
  { val: 5, label: "Vie" },
  { val: 6, label: "Sáb" },
];

function ScheduleBadge({ schedule }: { schedule?: StorefrontSchedule }) {
  const { estado } = evaluarSchedule(schedule);
  if (estado === "siempre") {
    return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-300 border border-slate-700">
        Siempre visible
      </span>
    );
  }
  if (estado === "activo_ahora") {
    return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
        Activo ahora
      </span>
    );
  }
  if (estado === "programado") {
    return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
        Programado
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/15 text-red-300 border border-red-500/30">
      Vencido
    </span>
  );
}

function ScheduleEditor({
  schedule,
  onChange,
}: {
  schedule?: StorefrontSchedule;
  onChange: (next: StorefrontSchedule) => void;
}) {
  const curr: StorefrontSchedule = schedule || {
    enabled: false,
    startsAt: "",
    endsAt: "",
    daysOfWeek: [],
    timezone: "America/Caracas",
  };

  function toggleDay(day: number) {
    const prev = Array.isArray(curr.daysOfWeek) ? curr.daysOfWeek : [];
    const next = prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day];
    onChange({ ...curr, daysOfWeek: next });
  }

  return (
    <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <label className="flex items-center gap-2 font-bold text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={curr.enabled}
            onChange={(e) => onChange({ ...curr, enabled: e.target.checked })}
            className="rounded border-slate-600 bg-slate-900 text-emerald-500"
          />
          <CalendarClock className="w-3.5 h-3.5 text-cyan-400" />
          <span>Programar por fecha / horario</span>
        </label>
        <ScheduleBadge schedule={curr} />
      </div>

      {curr.enabled && (
        <div className="space-y-2.5 pt-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <span className="text-[10px] text-slate-400 block mb-1">Inicio (Fecha y Hora)</span>
              <input
                type="datetime-local"
                value={curr.startsAt || ""}
                onChange={(e) => onChange({ ...curr, startsAt: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white text-[11px]"
              />
            </div>
            <div>
              <span className="text-[10px] text-slate-400 block mb-1">Fin (Fecha y Hora)</span>
              <input
                type="datetime-local"
                value={curr.endsAt || ""}
                onChange={(e) => onChange({ ...curr, endsAt: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white text-[11px]"
              />
            </div>
          </div>

          <div>
            <span className="text-[10px] text-slate-400 block mb-1">
              Días activos (vacío = todos los días)
            </span>
            <div className="flex flex-wrap gap-1">
              {DIAS_SEMANA.map((d) => {
                const active = curr.daysOfWeek?.includes(d.val);
                return (
                  <button
                    key={d.val}
                    type="button"
                    onClick={() => toggleDay(d.val)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                      active
                        ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-300"
                        : "bg-slate-900 border-slate-700 text-slate-400"
                    }`}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function VistaCatalogoTab({ showToast }: VistaCatalogoTabProps) {
  const [config, setConfig] = useState<StorefrontConfig>(DEFAULT_STOREFRONT_CONFIG);
  const [undoStack, setUndoStack] = useState<StorefrontConfig[]>([]);
  const [historial, setHistorial] = useState<StorefrontHistoryEntry[]>([]);
  const [configVersion, setConfigVersion] = useState<number>(1);
  const [loading, setLoading] = useState(true);
  const [savingDraft, setSavingDraft] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [subTab, setSubTab] = useState<EditorSubTab>("secciones");
  const [previewDark, setPreviewDark] = useState(false);
  const [expandedSecId, setExpandedSecId] = useState<string | null>(null);

  const cargarConfiguracion = useCallback(async () => {
    setLoading(true);
    try {
      const conf = await obtenerConfiguracionTienda();
      const base = conf.vista_catalogo_borrador || conf.vista_catalogo_config;
      setConfig(normalizarStorefrontConfig(base));
      setConfigVersion(Number(conf.config_version) || 1);
      setHistorial(Array.isArray(conf.vista_catalogo_historial) ? conf.vista_catalogo_historial : []);
    } catch {
      showToast("Error cargando configuración de vista catálogo", "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    cargarConfiguracion();
  }, [cargarConfiguracion]);

  const updateConfig = (updater: (prev: StorefrontConfig) => StorefrontConfig) => {
    setConfig((prev) => {
      setUndoStack((stack) => [prev, ...stack].slice(0, 20));
      return updater(prev);
    });
  };

  function handleUndo() {
    if (undoStack.length === 0) return;
    const [last, ...rest] = undoStack;
    setUndoStack(rest);
    setConfig(last);
    showToast("Cambio deshecho en el editor", "info");
  }

  function aplicarPreset(presetId: StorefrontPresetId) {
    const preset = STOREFRONT_PRESETS[presetId];
    if (!preset) return;
    updateConfig(() => normalizarStorefrontConfig(preset.config));
    showToast(`Preset "${preset.nombre}" cargado en el editor`, "info");
  }

  async function handleGuardarBorrador() {
    setSavingDraft(true);
    const res = await guardarBorradorVistaCatalogoAction(config);
    setSavingDraft(false);
    if (res.success) {
      showToast("Borrador guardado correctamente", "success");
    } else {
      showToast(res.error || "No se pudo guardar el borrador", "error");
    }
  }

  async function handlePublicarEnVivo() {
    setPublishing(true);
    const res = await publicarVistaCatalogoAction(config, `Publicación v${configVersion + 1}`);
    setPublishing(false);
    if (res.success) {
      if (res.config) setConfig(res.config);
      if (res.version) setConfigVersion(res.version);
      if (res.historial) setHistorial(res.historial);
      showToast("¡Vista del catálogo publicada en vivo para todos los compradores!", "success");
    } else {
      showToast(res.error || "No se pudo publicar la vista", "error");
    }
  }

  async function handleRestaurarDefecto() {
    setPublishing(true);
    const res = await restaurarDefectoVistaCatalogoAction();
    setPublishing(false);
    if (res.success && res.config) {
      setConfig(res.config);
      showToast("Vista restaurada a valores por defecto", "success");
    } else {
      showToast(res.error || "No se pudo restaurar por defecto", "error");
    }
  }

  async function handleSubirMedia(file: File, target: "heroBannerUrl" | "heroVideoUrl" | string) {
    setUploadingMedia(true);
    try {
      const supabase = createClient();
      const ext = (file.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "");
      const path = `storefront/${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
      const { error } = await supabase.storage.from("productos").upload(path, file, {
        contentType: file.type,
        upsert: false,
      });
      if (error) throw error;
      const { data: pub } = supabase.storage.from("productos").getPublicUrl(path);
      const url = pub?.publicUrl || "";
      if (!url) throw new Error("No se pudo obtener URL pública");

      if (target === "heroBannerUrl" || target === "heroVideoUrl") {
        updateConfig((prev) => ({
          ...prev,
          layout: { ...prev.layout, [target]: url },
        }));
      } else {
        updateConfig((prev) => ({
          ...prev,
          secciones: prev.secciones.map((s) =>
            s.id === target
              ? {
                  ...s,
                  media: {
                    id: `media-${Date.now()}`,
                    tipo: file.type.startsWith("video/") ? "video_mp4" : "imagen",
                    url,
                    titulo: file.name,
                  },
                }
              : s
          ),
        }));
      }
      showToast("Archivo multimedia subido correctamente", "success");
    } catch (err: any) {
      showToast(err?.message || "Error subiendo archivo multimedia", "error");
    } finally {
      setUploadingMedia(false);
    }
  }

  function moverSeccion(idx: number, dir: -1 | 1) {
    updateConfig((prev) => {
      const arr = [...prev.secciones];
      const targetIdx = idx + dir;
      if (targetIdx < 0 || targetIdx >= arr.length) return prev;
      [arr[idx], arr[targetIdx]] = [arr[targetIdx], arr[idx]];
      return {
        ...prev,
        secciones: arr.map((s, i) => ({ ...s, orden: i + 1 })),
      };
    });
  }

  function duplicarSeccion(sec: StorefrontSection) {
    updateConfig((prev) => {
      const copy: StorefrontSection = {
        ...sec,
        id: `sec-custom-${Date.now()}`,
        tipo: "bloque_custom",
        titulo: `${sec.titulo} (Copia)`,
        obligatoria: false,
        orden: prev.secciones.length + 1,
      };
      return { ...prev, secciones: [...prev.secciones, copy] };
    });
    showToast("Bloque personalizado duplicado", "info");
  }

  function agregarBloqueCustom() {
    updateConfig((prev) => {
      const nuevo: StorefrontSection = {
        id: `sec-custom-${Date.now()}`,
        tipo: "bloque_custom",
        titulo: "Banner Promocional Especial",
        subtitulo: "Aprovecha descuentos seleccionados por tiempo limitado.",
        badgeTexto: "PROMO ESPECIAL",
        ctaTexto: "Ver ofertas",
        ctaHref: "#productos",
        visible: true,
        obligatoria: false,
        orden: prev.secciones.length + 1,
        schedule: { enabled: false, timezone: "America/Caracas", daysOfWeek: [] },
      };
      return { ...prev, secciones: [...prev.secciones, nuevo] };
    });
  }

  function eliminarSeccion(id: string) {
    updateConfig((prev) => ({
      ...prev,
      secciones: prev.secciones
        .filter((s) => s.id !== id || s.obligatoria)
        .map((s, i) => ({ ...s, orden: i + 1 })),
    }));
  }

  function agregarTarjetaConfianza() {
    updateConfig((prev) => ({
      ...prev,
      tarjetasConfianza: [
        ...prev.tarjetasConfianza,
        {
          id: `trust-${Date.now()}`,
          icono: "sparkles",
          titulo: "Nueva Garantía",
          subtitulo: "Descripción breve para el comprador",
          visible: true,
        },
      ],
    }));
  }

  function moverTarjeta(idx: number, dir: -1 | 1) {
    updateConfig((prev) => {
      const arr = [...prev.tarjetasConfianza];
      const target = idx + dir;
      if (target < 0 || target >= arr.length) return prev;
      [arr[idx], arr[target]] = [arr[target], arr[idx]];
      return { ...prev, tarjetasConfianza: arr };
    });
  }

  if (loading) {
    return (
      <div className="py-16 flex items-center justify-center gap-3 text-slate-400 text-sm">
        <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
        <span>Cargando editor de Vista Catálogo...</span>
      </div>
    );
  }

  const palette = previewDark ? config.colores.oscuro : config.colores.claro;

  return (
    <div className="space-y-6 select-text">
      {/* Cabecera de Control en Tiempo Real */}
      <div className="p-5 rounded-3xl bg-slate-900/90 border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 uppercase">
              Versión v{configVersion}
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
              Realtime Activo
            </span>
          </div>
          <h2 className="font-display font-extrabold text-lg sm:text-xl text-white mt-1.5">
            Configuración de Vista Catálogo
          </h2>
          <p className="text-xs text-slate-400">
            Personaliza secciones, textos, colores, media, animaciones y programación horaria en tiempo real.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1.5 disabled:opacity-40"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>Deshacer ({undoStack.length})</span>
          </button>

          <button
            type="button"
            onClick={handleGuardarBorrador}
            disabled={savingDraft}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-cyan-300 flex items-center gap-1.5 disabled:opacity-60"
          >
            {savingDraft ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>Guardar borrador</span>
          </button>

          <button
            type="button"
            onClick={handlePublicarEnVivo}
            disabled={publishing}
            className="px-4 py-2 rounded-xl bg-[#84CC16] hover:bg-[#65A30D] text-[#14532D] text-xs font-black flex items-center gap-1.5 shadow-lg shadow-lime-500/10 disabled:opacity-60"
          >
            {publishing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            <span>Publicar en vivo</span>
          </button>

          <button
            type="button"
            onClick={handleRestaurarDefecto}
            disabled={publishing}
            className="px-3 py-2 rounded-xl bg-red-950/50 hover:bg-red-900/50 border border-red-500/30 text-xs font-bold text-red-300 flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restaurar defecto</span>
          </button>
        </div>
      </div>

      {/* Presets Rápidos */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {(Object.keys(STOREFRONT_PRESETS) as StorefrontPresetId[]).map((pid) => {
          const p = STOREFRONT_PRESETS[pid];
          const active = config.preset === pid;
          return (
            <button
              key={pid}
              type="button"
              onClick={() => aplicarPreset(pid)}
              className={`p-4 rounded-2xl border text-left transition-all ${
                active
                  ? "bg-emerald-950/40 border-[#84CC16] shadow-md"
                  : "bg-slate-900/70 border-slate-800 hover:border-slate-700"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-display font-bold text-sm text-white">{p.nombre}</span>
                {active && <CheckCircle2 className="w-4 h-4 text-[#84CC16]" />}
              </div>
              <p className="text-[11px] text-slate-400 mt-1">{p.descripcion}</p>
            </button>
          );
        })}
      </div>

      {/* Sub-navegación del editor */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        {[
          { id: "secciones", label: "Secciones y Schedule", icon: Layers },
          { id: "textos", label: "Textos y Tarjetas", icon: Type },
          { id: "colores", label: "Colores y Diseño", icon: Palette },
          { id: "media", label: "Imágenes y Videos", icon: ImageIcon },
          { id: "animaciones", label: "Animaciones", icon: Sparkles },
          { id: "historial", label: `Historial (${historial.length})`, icon: History },
        ].map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as EditorSubTab)}
              className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-colors ${
                active
                  ? "bg-[#064E3B] border-[#84CC16]/50 text-[#84CC16]"
                  : "bg-slate-900 border-slate-800 text-slate-400 hover:text-white"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Layout Editor (Izquierda) + Vista Previa en Vivo (Derecha) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 space-y-4">
          {subTab === "secciones" && (
            <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display font-bold text-sm text-white">
                  Orden, Visibilidad y Programación de Secciones
                </h3>
                <button
                  type="button"
                  onClick={agregarBloqueCustom}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Bloque Custom</span>
                </button>
              </div>

              <div className="space-y-2.5">
                {config.secciones.map((sec, idx) => {
                  const isExpanded = expandedSecId === sec.id;
                  return (
                    <div
                      key={sec.id}
                      className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[10px] font-mono text-slate-500 w-5">
                            #{idx + 1}
                          </span>
                          <span className="font-bold text-xs text-white truncate">
                            {sec.titulo}
                          </span>
                          <ScheduleBadge schedule={sec.schedule} />
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => moverSeccion(idx, -1)}
                            disabled={idx === 0}
                            className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 disabled:opacity-30"
                            title="Subir"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moverSeccion(idx, 1)}
                            disabled={idx === config.secciones.length - 1}
                            className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 disabled:opacity-30"
                            title="Bajar"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateConfig((prev) => ({
                                ...prev,
                                secciones: prev.secciones.map((s) =>
                                  s.id === sec.id ? { ...s, visible: !s.visible } : s
                                ),
                              }))
                            }
                            className={`p-1.5 rounded-lg border ${
                              sec.visible
                                ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-400"
                                : "bg-slate-900 border-slate-800 text-slate-500"
                            }`}
                            title={sec.visible ? "Ocultar" : "Mostrar"}
                          >
                            {sec.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => duplicarSeccion(sec)}
                            className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-cyan-300"
                            title="Duplicar como bloque custom"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          {!sec.obligatoria && (
                            <button
                              type="button"
                              onClick={() => eliminarSeccion(sec.id)}
                              className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-red-400"
                              title="Eliminar sección"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setExpandedSecId(isExpanded ? null : sec.id)}
                            className="px-2 py-1 rounded-lg bg-slate-800 text-[10px] font-bold text-slate-200"
                          >
                            {isExpanded ? "Cerrar" : "Editar"}
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="pt-2 border-t border-slate-800 space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                            <div>
                              <span className="text-[10px] text-slate-400 block mb-1">Título de sección</span>
                              <input
                                type="text"
                                value={sec.titulo}
                                onChange={(e) =>
                                  updateConfig((prev) => ({
                                    ...prev,
                                    secciones: prev.secciones.map((s) =>
                                      s.id === sec.id ? { ...s, titulo: e.target.value } : s
                                    ),
                                  }))
                                }
                                className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                              />
                            </div>
                            {sec.tipo === "bloque_custom" && (
                              <div>
                                <span className="text-[10px] text-slate-400 block mb-1">Badge</span>
                                <input
                                  type="text"
                                  value={sec.badgeTexto || ""}
                                  onChange={(e) =>
                                    updateConfig((prev) => ({
                                      ...prev,
                                      secciones: prev.secciones.map((s) =>
                                        s.id === sec.id ? { ...s, badgeTexto: e.target.value } : s
                                      ),
                                    }))
                                  }
                                  className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                                />
                              </div>
                            )}
                          </div>

                          {sec.tipo === "bloque_custom" && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                              <div className="sm:col-span-2">
                                <span className="text-[10px] text-slate-400 block mb-1">Subtítulo / Descripción</span>
                                <input
                                  type="text"
                                  value={sec.subtitulo || ""}
                                  onChange={(e) =>
                                    updateConfig((prev) => ({
                                      ...prev,
                                      secciones: prev.secciones.map((s) =>
                                        s.id === sec.id ? { ...s, subtitulo: e.target.value } : s
                                      ),
                                    }))
                                  }
                                  className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                                />
                              </div>
                              <div>
                                <span className="text-[10px] text-slate-400 block mb-1">Texto botón CTA</span>
                                <input
                                  type="text"
                                  value={sec.ctaTexto || ""}
                                  onChange={(e) =>
                                    updateConfig((prev) => ({
                                      ...prev,
                                      secciones: prev.secciones.map((s) =>
                                        s.id === sec.id ? { ...s, ctaTexto: e.target.value } : s
                                      ),
                                    }))
                                  }
                                  className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                                />
                              </div>
                              <div>
                                <span className="text-[10px] text-slate-400 block mb-1">URL / Ancla CTA</span>
                                <input
                                  type="text"
                                  value={sec.ctaHref || ""}
                                  onChange={(e) =>
                                    updateConfig((prev) => ({
                                      ...prev,
                                      secciones: prev.secciones.map((s) =>
                                        s.id === sec.id ? { ...s, ctaHref: e.target.value } : s
                                      ),
                                    }))
                                  }
                                  className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                                />
                              </div>
                            </div>
                          )}

                          <ScheduleEditor
                            schedule={sec.schedule}
                            onChange={(next) =>
                              updateConfig((prev) => ({
                                ...prev,
                                secciones: prev.secciones.map((s) =>
                                  s.id === sec.id ? { ...s, schedule: next } : s
                                ),
                              }))
                            }
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {subTab === "textos" && (
            <div className="space-y-4">
              <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3 text-xs">
                <h3 className="font-display font-bold text-sm text-white">
                  Textos, Badges y Footer del Catálogo
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <span className="text-[10px] text-slate-400 block mb-1">Subtítulo bajo marca</span>
                    <input
                      type="text"
                      value={config.textos.subtituloMarca}
                      onChange={(e) =>
                        updateConfig((p) => ({ ...p, textos: { ...p.textos, subtituloMarca: e.target.value } }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block mb-1">Badge derecho barra superior</span>
                    <input
                      type="text"
                      value={config.textos.cintilloDerecha}
                      onChange={(e) =>
                        updateConfig((p) => ({ ...p, textos: { ...p.textos, cintilloDerecha: e.target.value } }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-[10px] text-slate-400 block mb-1">Cintillo de envíos</span>
                    <input
                      type="text"
                      value={config.textos.cintilloEnvios}
                      onChange={(e) =>
                        updateConfig((p) => ({ ...p, textos: { ...p.textos, cintilloEnvios: e.target.value } }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block mb-1">Hero Título</span>
                    <input
                      type="text"
                      value={config.textos.heroTitulo}
                      onChange={(e) =>
                        updateConfig((p) => ({ ...p, textos: { ...p.textos, heroTitulo: e.target.value } }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block mb-1">Hero Resaltado</span>
                    <input
                      type="text"
                      value={config.textos.heroTituloResaltado}
                      onChange={(e) =>
                        updateConfig((p) => ({ ...p, textos: { ...p.textos, heroTituloResaltado: e.target.value } }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-[10px] text-slate-400 block mb-1">Hero Descripción</span>
                    <textarea
                      rows={2}
                      value={config.textos.heroDescripcion}
                      onChange={(e) =>
                        updateConfig((p) => ({ ...p, textos: { ...p.textos, heroDescripcion: e.target.value } }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block mb-1">Hero CTA</span>
                    <input
                      type="text"
                      value={config.textos.heroCta}
                      onChange={(e) =>
                        updateConfig((p) => ({ ...p, textos: { ...p.textos, heroCta: e.target.value } }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block mb-1">Hero Garantía</span>
                    <input
                      type="text"
                      value={config.textos.heroGarantia}
                      onChange={(e) =>
                        updateConfig((p) => ({ ...p, textos: { ...p.textos, heroGarantia: e.target.value } }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-[10px] text-slate-400 block mb-1">Descripción Footer</span>
                    <textarea
                      rows={2}
                      value={config.textos.footerDescripcion}
                      onChange={(e) =>
                        updateConfig((p) => ({ ...p, textos: { ...p.textos, footerDescripcion: e.target.value } }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                    />
                  </div>
                </div>
              </div>

              {/* CRUD Tarjetas de Confianza */}
              <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <h3 className="font-display font-bold text-sm text-white">
                    Tarjetas de Confianza / Promos
                  </h3>
                  <button
                    type="button"
                    onClick={agregarTarjetaConfianza}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Añadir Tarjeta</span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  {config.tarjetasConfianza.map((tc, idx) => (
                    <div
                      key={tc.id}
                      className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white">{tc.titulo}</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => moverTarjeta(idx, -1)}
                            disabled={idx === 0}
                            className="p-1 rounded bg-slate-900 border border-slate-800 text-slate-300 disabled:opacity-30"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moverTarjeta(idx, 1)}
                            disabled={idx === config.tarjetasConfianza.length - 1}
                            className="p-1 rounded bg-slate-900 border border-slate-800 text-slate-300 disabled:opacity-30"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateConfig((p) => ({
                                ...p,
                                tarjetasConfianza: p.tarjetasConfianza.filter((t) => t.id !== tc.id),
                              }))
                            }
                            className="p-1 rounded bg-slate-900 border border-slate-800 text-red-400"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <select
                          value={tc.icono}
                          onChange={(e) =>
                            updateConfig((p) => ({
                              ...p,
                              tarjetasConfianza: p.tarjetasConfianza.map((t) =>
                                t.id === tc.id ? { ...t, icono: e.target.value as StorefrontTrustCard["icono"] } : t
                              ),
                            }))
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                        >
                          <option value="truck">Camión (Envíos)</option>
                          <option value="shield">Escudo (Seguridad)</option>
                          <option value="clock">Reloj (Abono/Tiempo)</option>
                          <option value="sparkles">Destellos (Promo)</option>
                          <option value="star">Estrella</option>
                          <option value="package">Paquete</option>
                        </select>
                        <input
                          type="text"
                          value={tc.titulo}
                          onChange={(e) =>
                            updateConfig((p) => ({
                              ...p,
                              tarjetasConfianza: p.tarjetasConfianza.map((t) =>
                                t.id === tc.id ? { ...t, titulo: e.target.value } : t
                              ),
                            }))
                          }
                          placeholder="Título"
                          className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                        />
                        <input
                          type="text"
                          value={tc.subtitulo}
                          onChange={(e) =>
                            updateConfig((p) => ({
                              ...p,
                              tarjetasConfianza: p.tarjetasConfianza.map((t) =>
                                t.id === tc.id ? { ...t, subtitulo: e.target.value } : t
                              ),
                            }))
                          }
                          placeholder="Subtítulo"
                          className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {subTab === "colores" && (
            <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-5 text-xs">
              <h3 className="font-display font-bold text-sm text-white">
                Paleta Claro / Oscuro, Layout y Modo Operativo
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(["claro", "oscuro"] as const).map((modo) => (
                  <div key={modo} className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                    <span className="font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                      {modo === "claro" ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-cyan-400" />}
                      Tema {modo}
                    </span>
                    {(["background", "surface", "accent", "text", "border"] as const).map((key) => (
                      <div key={key} className="flex items-center justify-between gap-2">
                        <span className="text-slate-400 capitalize">{key}</span>
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={config.colores[modo][key]}
                            onChange={(e) =>
                              updateConfig((p) => ({
                                ...p,
                                colores: {
                                  ...p.colores,
                                  [modo]: { ...p.colores[modo], [key]: e.target.value },
                                },
                              }))
                            }
                            className="w-8 h-7 rounded border border-slate-700 bg-transparent cursor-pointer"
                          />
                          <span className="font-mono text-[11px] text-slate-300 w-16">
                            {config.colores[modo][key]}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <span className="text-[10px] text-slate-400 block mb-1">Columnas Desktop</span>
                  <select
                    value={config.layout.columnasDesktop}
                    onChange={(e) =>
                      updateConfig((p) => ({
                        ...p,
                        layout: { ...p.layout, columnasDesktop: Number(e.target.value) as 3 | 4 | 5 },
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value={3}>3 columnas</option>
                    <option value={4}>4 columnas (Recomendado)</option>
                    <option value={5}>5 columnas</option>
                  </select>
                </div>

                <div>
                  <span className="text-[10px] text-slate-400 block mb-1">Columnas Móvil</span>
                  <select
                    value={config.layout.columnasMovil}
                    onChange={(e) =>
                      updateConfig((p) => ({
                        ...p,
                        layout: { ...p.layout, columnasMovil: Number(e.target.value) as 1 | 2 },
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value={1}>1 columna</option>
                    <option value={2}>2 columnas</option>
                  </select>
                </div>

                <div>
                  <span className="text-[10px] text-slate-400 block mb-1">Radio de bordes</span>
                  <select
                    value={config.layout.radioBordes}
                    onChange={(e) =>
                      updateConfig((p) => ({
                        ...p,
                        layout: { ...p.layout, radioBordes: e.target.value as StorefrontConfig["layout"]["radioBordes"] },
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value="md">Suave (md)</option>
                    <option value="xl">Moderno (xl)</option>
                    <option value="2xl">Boutique (2xl)</option>
                    <option value="3xl">Orgánico (3xl)</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {subTab === "media" && (
            <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4 text-xs">
              <h3 className="font-display font-bold text-sm text-white">
                Imágenes de Banner y Videos Extra (Storage o Embed Seguro)
              </h3>

              <div className="space-y-3">
                <div>
                  <span className="text-[10px] text-slate-400 block mb-1">
                    Imagen de fondo / Banner Hero (URL o subir archivo)
                  </span>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={config.layout.heroBannerUrl || ""}
                      onChange={(e) =>
                        updateConfig((p) => ({
                          ...p,
                          layout: { ...p.layout, heroBannerUrl: sanitizarUrlMedia(e.target.value) },
                        }))
                      }
                      placeholder="https://..."
                      className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                    />
                    <label className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 font-bold cursor-pointer flex items-center gap-1.5 shrink-0">
                      {uploadingMedia ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      <span>Subir</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleSubirMedia(f, "heroBannerUrl");
                        }}
                      />
                    </label>
                  </div>
                </div>

                <div>
                  <span className="text-[10px] text-slate-400 block mb-1">
                    Video Promocional Hero (MP4/WebM o YouTube/Vimeo)
                  </span>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={config.layout.heroVideoUrl || ""}
                      onChange={(e) =>
                        updateConfig((p) => ({
                          ...p,
                          layout: { ...p.layout, heroVideoUrl: sanitizarUrlMedia(e.target.value) },
                        }))
                      }
                      placeholder="https://... (.mp4, youtube.com, vimeo.com)"
                      className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                    />
                    <label className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-300 font-bold cursor-pointer flex items-center gap-1.5 shrink-0">
                      <Video className="w-3.5 h-3.5" />
                      <span>Subir MP4</span>
                      <input
                        type="file"
                        accept="video/mp4,video/webm"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleSubirMedia(f, "heroVideoUrl");
                        }}
                      />
                    </label>
                  </div>
                </div>
              </div>
            </div>
          )}

          {subTab === "animaciones" && (
            <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4 text-xs">
              <h3 className="font-display font-bold text-sm text-white">
                Animaciones, Transiciones y Efectos (respeta prefers-reduced-motion)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <span className="text-[10px] text-slate-400 block mb-1">Animación de entrada</span>
                  <select
                    value={config.animaciones.entrada}
                    onChange={(e) =>
                      updateConfig((p) => ({
                        ...p,
                        animaciones: { ...p.animaciones, entrada: e.target.value as StorefrontConfig["animaciones"]["entrada"] },
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value="none">Sin animación</option>
                    <option value="fade">Fade suave</option>
                    <option value="slide_up">Deslizar hacia arriba</option>
                    <option value="zoom">Zoom sutil</option>
                  </select>
                </div>

                <div>
                  <span className="text-[10px] text-slate-400 block mb-1">Hover de tarjetas</span>
                  <select
                    value={config.animaciones.hoverTarjeta}
                    onChange={(e) =>
                      updateConfig((p) => ({
                        ...p,
                        animaciones: { ...p.animaciones, hoverTarjeta: e.target.value as StorefrontConfig["animaciones"]["hoverTarjeta"] },
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value="none">Estático</option>
                    <option value="lift">Elevación (Lift)</option>
                    <option value="glow">Brillo de borde (Glow)</option>
                    <option value="scale">Escala suave</option>
                  </select>
                </div>

                <div>
                  <span className="text-[10px] text-slate-400 block mb-1">
                    Duración ({config.animaciones.duracionMs} ms)
                  </span>
                  <input
                    type="range"
                    min={100}
                    max={500}
                    step={50}
                    value={config.animaciones.duracionMs}
                    onChange={(e) =>
                      updateConfig((p) => ({
                        ...p,
                        animaciones: { ...p.animaciones, duracionMs: Number(e.target.value) },
                      }))
                    }
                    className="w-full accent-[#84CC16]"
                  />
                </div>

                <label className="flex items-center gap-2 p-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.animaciones.efectosBlur}
                    onChange={(e) =>
                      updateConfig((p) => ({
                        ...p,
                        animaciones: { ...p.animaciones, efectosBlur: e.target.checked },
                      }))
                    }
                    className="rounded border-slate-600"
                  />
                  <span className="font-bold text-slate-200">Activar efectos Glass / Blur</span>
                </label>
              </div>
            </div>
          )}

          {subTab === "historial" && (
            <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3 text-xs">
              <h3 className="font-display font-bold text-sm text-white">
                Historial de Versiones Publicadas (Rollback)
              </h3>
              {historial.length === 0 ? (
                <p className="text-slate-400 py-6 text-center">
                  Aún no hay versiones anteriores registradas. Al publicar cambios se guardará aquí el snapshot anterior.
                </p>
              ) : (
                <div className="space-y-2 max-h-96 overflow-y-auto">
                  {historial.map((h, i) => (
                    <div
                      key={`${h.version}-${i}`}
                      className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-mono font-bold text-emerald-400">
                          v{h.version} — {h.nota || "Publicación"}
                        </span>
                        <span className="block text-[11px] text-slate-400">
                          {new Date(h.savedAt).toLocaleString("es-VE")} • {h.savedBy || "admin"}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          updateConfig(() => normalizarStorefrontConfig(h.config));
                          showToast(`Versión v${h.version} cargada en el editor. Pulsa "Publicar en vivo" para aplicarla.`, "info");
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 font-bold"
                      >
                        Cargar
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Vista Previa Embebida en Vivo */}
        <div className="xl:col-span-5 space-y-3 sticky top-4">
          <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <LayoutTemplate className="w-4 h-4 text-[#84CC16]" />
                Vista Previa en Vivo
              </span>
              <button
                type="button"
                onClick={() => setPreviewDark((v) => !v)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-200 flex items-center gap-1"
              >
                {previewDark ? <Moon className="w-3 h-3 text-cyan-400" /> : <Sun className="w-3 h-3 text-amber-400" />}
                <span>{previewDark ? "Oscuro" : "Claro"}</span>
              </button>
            </div>

            <div
              className="rounded-2xl overflow-hidden border p-3 space-y-3 transition-colors"
              style={{
                backgroundColor: palette.background,
                color: palette.text,
                borderColor: palette.border,
              }}
            >
              {config.secciones
                .filter((s) => s.visible && evaluarSchedule(s.schedule).activo)
                .map((sec) => {
                  if (sec.tipo === "barra_tasa") {
                    return (
                      <div
                        key={sec.id}
                        className="px-3 py-1.5 rounded-lg text-[10px] font-bold flex items-center justify-between text-white"
                        style={{ backgroundColor: "#064E3B" }}
                      >
                        <span className="truncate">{config.textos.cintilloEnvios}</span>
                        <span className="text-[#84CC16] shrink-0">{config.textos.cintilloDerecha}</span>
                      </div>
                    );
                  }
                  if (sec.tipo === "header") {
                    return (
                      <div
                        key={sec.id}
                        className="px-3 py-2 rounded-xl border flex items-center justify-between text-xs"
                        style={{ backgroundColor: palette.surface, borderColor: palette.border }}
                      >
                        <span className="font-extrabold truncate">{config.textos.subtituloMarca}</span>
                        <span
                          className="px-2 py-0.5 rounded-lg text-[10px] font-bold text-white"
                          style={{ backgroundColor: palette.accent }}
                        >
                          Carrito
                        </span>
                      </div>
                    );
                  }
                  if (sec.tipo === "hero") {
                    const videoInfo = extraerEmbedVideo(config.layout.heroVideoUrl || "");
                    return (
                      <div
                        key={sec.id}
                        className="p-4 rounded-xl bg-gradient-to-br from-[#064E3B] to-[#022C21] text-white space-y-2 relative overflow-hidden"
                      >
                        {config.layout.heroBannerUrl && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={config.layout.heroBannerUrl}
                            alt="Banner preview"
                            className="absolute inset-0 w-full h-full object-cover opacity-25 pointer-events-none"
                          />
                        )}
                        <span className="relative text-[10px] text-[#84CC16] font-bold block">
                          {config.textos.heroBadge}
                        </span>
                        <p className="relative font-display font-extrabold text-sm leading-tight">
                          {config.textos.heroTitulo}{" "}
                          <span className="text-[#84CC16]">{config.textos.heroTituloResaltado}</span>
                        </p>
                        <p className="relative text-[10px] text-emerald-100/80 line-clamp-2">
                          {config.textos.heroDescripcion}
                        </p>
                        {videoInfo.tipo !== "none" && (
                          <div className="relative text-[9px] text-cyan-300 font-mono">
                            ▶ Video adjunto configurado
                          </div>
                        )}
                      </div>
                    );
                  }
                  if (sec.tipo === "productos") {
                    return (
                      <div key={sec.id} className="space-y-1.5">
                        <span className="text-[10px] font-bold uppercase opacity-70 block">
                          Catálogo ({config.layout.columnasDesktop} cols desktop / {config.layout.columnasMovil} móvil)
                        </span>
                        <div className="grid grid-cols-2 gap-2">
                          {[1, 2].map((n) => (
                            <div
                              key={n}
                              className="p-2 rounded-xl border text-[10px]"
                              style={{ backgroundColor: palette.surface, borderColor: palette.border }}
                            >
                              <div className="h-10 rounded-lg bg-slate-500/20 mb-1.5" />
                              <span className="font-bold block truncate">Producto #{n}</span>
                              <span className="font-mono text-[9px] opacity-75">$25.00</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  }
                  if (sec.tipo === "bloque_custom") {
                    return (
                      <div
                        key={sec.id}
                        className="p-3 rounded-xl border space-y-1"
                        style={{ backgroundColor: palette.surface, borderColor: palette.border }}
                      >
                        {sec.badgeTexto && (
                          <span className="text-[9px] font-black uppercase text-[#84CC16] bg-[#064E3B] px-2 py-0.5 rounded">
                            {sec.badgeTexto}
                          </span>
                        )}
                        <p className="font-bold text-xs">{sec.titulo}</p>
                        {sec.subtitulo && <p className="text-[10px] opacity-75">{sec.subtitulo}</p>}
                      </div>
                    );
                  }
                  return (
                    <div
                      key={sec.id}
                      className="px-3 py-1.5 rounded-lg border text-[10px] font-semibold opacity-80"
                      style={{ backgroundColor: palette.surface, borderColor: palette.border }}
                    >
                      {sec.titulo}
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
