"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  Image as ImageIcon,
  Video,
  DollarSign,
  Package,
  Tag,
  Save,
  RefreshCw,
  UploadCloud,
  CheckCircle2,
  Film,
  Link2,
  Loader2,
  Plus,
} from "lucide-react";
import { ProductoRow, CategoriaRow } from "@/types/database.types";
import { sanitizarNumero } from "@/utils/currency";
import { guardarProducto } from "@/actions/products";
import { obtenerCategorias } from "@/actions/categories";
import { createClient } from "@/lib/supabase/client";
import { subirMultimediaProducto } from "@/services/catalog.service";

interface ProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  producto?: ProductoRow | null;
  tasaBcv: number;
  categorias?: CategoriaRow[];
  showToast: (msg: string, type: "success" | "error" | "info") => void;
}

function extraerMensajeError(err: unknown): string {
  if (!err) return "Error desconocido";
  if (typeof err === "string") return err;
  if (err instanceof Error) return err.message;
  if (typeof err === "object") {
    const obj = err as Record<string, any>;
    const mensaje = obj.message || obj.error_description || obj.error;
    const detalles = obj.details ? ` (${obj.details})` : "";
    const hint = obj.hint ? ` - Sugerencia: ${obj.hint}` : "";
    if (mensaje) return `${mensaje}${detalles}${hint}`;
    try {
      return JSON.stringify(err);
    } catch {
      return "Error de base de datos en Supabase";
    }
  }
  return String(err);
}

export function ProductModal({
  isOpen,
  onClose,
  onSaved,
  producto,
  tasaBcv,
  categorias,
  showToast,
}: ProductModalProps) {
  const [saving, setSaving] = useState(false);
  const [titulo, setTitulo] = useState("");
  const [sku, setSku] = useState("");
  const [prioridad, setPrioridad] = useState("1");
  const [tagPromo, setTagPromo] = useState("");
  const [caracteristicas, setCaracteristicas] = useState("");
  const [modoUso, setModoUso] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [categoriaId, setCategoriaId] = useState<string>("");
  const [precioBase, setPrecioBase] = useState("");
  const [costoUsd, setCostoUsd] = useState("0");
  const [precioMayorUsd, setPrecioMayorUsd] = useState("");
  const [minCantidadMayor, setMinCantidadMayor] = useState("6");
  const [stockMinimo, setStockMinimo] = useState("3");
  const [variantesTexto, setVariantesTexto] = useState("");
  const [precioVesInput, setPrecioVesInput] = useState("");
  const [editandoVes, setEditandoVes] = useState(false);
  const [unidadMedida, setUnidadMedida] = useState("unidad");
  const [stock, setStock] = useState("10");
  const [imagenUrl, setImagenUrl] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [enOferta, setEnOferta] = useState(false);
  const [precioOferta, setPrecioOferta] = useState("");
  const [activo, setActivo] = useState(true);

  // Estados para subida directa de archivos a Supabase Storage
  const [subiendoImagen, setSubiendoImagen] = useState(false);
  const [subiendoVideo, setSubiendoVideo] = useState(false);
  const [modoImagen, setModoImagen] = useState<"upload" | "url">("upload");
  const [modoVideo, setModoVideo] = useState<"upload" | "url">("upload");

  // Blindaje y carga dinámica de categorías disponibles
  const [listaCategorias, setListaCategorias] = useState<CategoriaRow[]>([]);
  const [mostrarNuevaCat, setMostrarNuevaCat] = useState(false);
  const [nuevaCatNombre, setNuevaCatNombre] = useState("");
  const [guardandoCat, setGuardandoCat] = useState(false);

  useEffect(() => {
    if (Array.isArray(categorias) && categorias.length > 0) {
      setListaCategorias(categorias);
    } else {
      obtenerCategorias(true)
        .then((data) => setListaCategorias(Array.isArray(data) ? data : []))
        .catch(() => setListaCategorias([]));
    }
  }, [categorias, isOpen]);

  useEffect(() => {
    if (producto) {
      setTitulo(producto.titulo || producto.nombre || "");
      setSku((producto as any).sku || "");
      setPrioridad(String((producto as any).prioridad || "1"));
      setTagPromo((producto as any).tag_promo || "");
      setCaracteristicas((producto as any).caracteristicas || "");
      setModoUso((producto as any).modo_uso || "");
      setDescripcion(producto.descripcion || "");
      setCategoriaId(producto.categoria_id || "");
      setPrecioBase(
        producto.precio_base ||
        (producto.precio_usd !== undefined && producto.precio_usd !== null
          ? producto.precio_usd.toString()
          : "0.00")
      );
      setCostoUsd(String((producto as any).costo_usd ?? "0"));
      setPrecioMayorUsd(
        (producto as any).precio_mayor_usd !== null && (producto as any).precio_mayor_usd !== undefined
          ? String((producto as any).precio_mayor_usd)
          : ""
      );
      setMinCantidadMayor(String((producto as any).min_cantidad_mayor ?? "6"));
      setStockMinimo(String((producto as any).stock_minimo ?? "3"));
      setVariantesTexto(
        Array.isArray((producto as any).variantes)
          ? (producto as any).variantes.join(", ")
          : ""
      );
      setPrecioVesInput(
        (parseFloat(String(producto.precio_usd || producto.precio_base || 0)) * tasaBcv).toFixed(2)
      );
      setUnidadMedida(producto.unidad_medida || "unidad");
      setStock(producto.stock ? producto.stock.toString() : "0");
      const img = producto.imagen_url || (producto.imagenes && producto.imagenes[0]) || "";
      setImagenUrl(img);
      setVideoUrl(producto.video_url || "");
      setEnOferta(Boolean(producto.en_oferta));
      setPrecioOferta(
        producto.precio_oferta !== undefined && producto.precio_oferta !== null
          ? producto.precio_oferta.toString()
          : ""
      );
      setActivo(producto.activo ?? true);
      if (img) setModoImagen("upload");
      if (producto.video_url) setModoVideo("upload");
    } else {
      setTitulo("");
      setSku("");
      setPrioridad("1");
      setTagPromo("");
      setCaracteristicas("");
      setModoUso("");
      setDescripcion("");
      setCategoriaId("");
      setPrecioBase("");
      setCostoUsd("0");
      setPrecioMayorUsd("");
      setMinCantidadMayor("6");
      setStockMinimo("3");
      setVariantesTexto("");
      setPrecioVesInput("");
      setUnidadMedida("unidad");
      setStock("10");
      setImagenUrl("");
      setVideoUrl("");
      setEnOferta(false);
      setPrecioOferta("");
      setActivo(true);
      setModoImagen("upload");
      setModoVideo("upload");
      setMostrarNuevaCat(false);
      setNuevaCatNombre("");
    }
  }, [producto, categorias, isOpen, tasaBcv]);

  async function handleCrearCategoria() {
    if (!nuevaCatNombre.trim()) return;
    setGuardandoCat(true);
    try {
      const fd = new FormData();
      fd.append("nombre", nuevaCatNombre.trim());
      fd.append("orden", "99");
      const { crearCategoria } = await import("@/actions/categories");
      const res = await crearCategoria(fd);
      if (res.success && res.categoria) {
        setListaCategorias((prev) => [...prev, res.categoria!]);
        setCategoriaId(res.categoria.id);
        setNuevaCatNombre("");
        setMostrarNuevaCat(false);
        showToast("Categoría creada exitosamente", "success");
      } else {
        showToast(res.error || "Error al crear categoría", "error");
      }
    } catch (e) {
      showToast("Error inesperado al crear categoría", "error");
    } finally {
      setGuardandoCat(false);
    }
  }

  if (!isOpen) return null;

  /**
   * Manejador de subida directa de archivos a Supabase Storage (Bucket 'productos')
   */
  async function handleUploadArchivo(
    e: React.ChangeEvent<HTMLInputElement>,
    tipo: "imagen" | "video"
  ) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (tipo === "imagen") {
      setSubiendoImagen(true);
    } else {
      setSubiendoVideo(true);
    }

    try {
      const supabase = createClient();
      const { url, error } = await subirMultimediaProducto(supabase, file, tipo);

      if (error || !url) {
        showToast(`Error al subir ${tipo}: ${error || "No se obtuvo URL pública"}`, "error");
        return;
      }

      if (tipo === "imagen") {
        setImagenUrl(url);
        showToast("Imagen subida exitosamente a Supabase Storage", "success");
      } else {
        setVideoUrl(url);
        showToast("Video subido exitosamente a Supabase Storage", "success");
      }
    } catch (err: unknown) {
      const msg = extraerMensajeError(err);
      console.error("Excepción en upload:", err);
      showToast(`Error al procesar archivo: ${msg}`, "error");
    } finally {
      if (tipo === "imagen") setSubiendoImagen(false);
      if (tipo === "video") setSubiendoVideo(false);
      e.target.value = "";
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);

    try {
      const tiendaId =
        process.env.NEXT_PUBLIC_TIENDA_ID || "00000000-0000-0000-0000-000000000001";

      if (!titulo.trim()) {
        showToast("El nombre del producto es obligatorio", "error");
        setSaving(false);
        return;
      }

      // 1. Sanitizar número de precio USD (reemplaza coma por punto y parseFloat)
      const precioNum = sanitizarNumero(precioBase, -1);
      if (precioNum < 0) {
        showToast("Por favor ingresa un precio válido en USD", "error");
        setSaving(false);
        return;
      }

      // 2. Sanitizar imágenes (array vacío [] si no se ingresó URL)
      const trimmedImg = imagenUrl.trim();
      const imagenesArray: string[] = trimmedImg ? [trimmedImg] : [];

      // 3. Sanitizar categoria_id: si está vacío o no seleccionado, enviar null estricto
      const categoriaIdLimpia =
        categoriaId &&
        categoriaId !== "all" &&
        categoriaId.trim() !== "" &&
        categoriaId.trim() !== "null"
          ? categoriaId.trim()
          : null;

      // 4. Ejecutar Server Action con compatibilidad dual
      const res = await guardarProducto({
        id: producto?.id,
        nombre: titulo.trim(),
        titulo: titulo.trim(),
        sku: sku.trim() || undefined,
        prioridad: sanitizarNumero(prioridad, 1),
        tag_promo: tagPromo.trim() || undefined,
        caracteristicas: caracteristicas.trim() || undefined,
        modo_uso: modoUso.trim() || undefined,
        descripcion: descripcion.trim() || null,
        precio_usd: precioNum,
        precio_base: precioNum.toFixed(2),
        costo_usd: sanitizarNumero(costoUsd, 0),
        precio_mayor_usd: precioMayorUsd.trim() ? sanitizarNumero(precioMayorUsd, 0) : null,
        min_cantidad_mayor: sanitizarNumero(minCantidadMayor, 6),
        stock_minimo: sanitizarNumero(stockMinimo, 3),
        variantes: variantesTexto
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean),
        stock: sanitizarNumero(stock, 0),
        categoria_id: categoriaIdLimpia,
        imagen_url: trimmedImg || null,
        imagenes: imagenesArray,
        imagen: trimmedImg || null,
        video_url: videoUrl.trim() || null,
        en_oferta: enOferta,
        precio_oferta: enOferta && precioOferta ? sanitizarNumero(precioOferta, 0) : null,
        activo: activo,
        tienda_id: tiendaId,
      });

      if (!res.success) {
        const detalle = res.error || "Error no especificado por la base de datos";
        console.error("Error al guardar producto:", detalle);
        showToast(`Error al guardar: ${detalle}`, "error");
        return;
      }

      showToast(
        producto?.id ? "Producto actualizado exitosamente" : "Producto creado exitosamente",
        "success"
      );
      onSaved();
      onClose();
    } catch (err: unknown) {
      const message = extraerMensajeError(err);
      console.error("Excepción inesperada en modal:", err);
      showToast(`Error al guardar: ${message}`, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/80 backdrop-blur-sm">
      <div className="bg-slate-900 border-t sm:border border-slate-700 rounded-t-3xl sm:rounded-2xl w-full sm:max-w-2xl overflow-hidden shadow-2xl animate-in fade-in zoom-in-95 max-h-[100dvh] sm:max-h-[90dvh] flex flex-col">
        {/* Header Modal */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/90 shrink-0">
          <div className="flex items-center gap-2">
            <Package className="w-5 h-5 text-cyan-400" />
            <h2 className="text-base sm:text-lg font-bold text-white">
              {producto ? "Editar Producto" : "Nuevo Producto por Encargo"}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Formulario */}
        <form id="product-form" onSubmit={handleSubmit} className="overflow-y-auto flex-1 min-h-0 p-4 sm:p-6 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:pb-6 space-y-4">
          {/* Nombre / Título */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
              Nombre del Producto *
            </label>
            <input
              type="text"
              required
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder="Ej. Nike Air Force 1 Retro Emerald"
              className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white text-sm focus:outline-none focus:border-cyan-500 transition-colors"
            />
          </div>

          {/* SKU, Prioridad Visual y Tag Promo */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                SKU / Código Modelo
              </label>
              <input
                type="text"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="Ej. ENC-CAL-001"
                className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white text-sm focus:outline-none focus:border-cyan-500 transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                Prioridad Visual (1 = Primero)
              </label>
              <input
                type="number"
                min="1"
                max="99"
                value={prioridad}
                onChange={(e) => setPrioridad(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white text-sm focus:outline-none focus:border-cyan-500 transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                Tag Promocional
              </label>
              <input
                type="text"
                value={tagPromo}
                onChange={(e) => setTagPromo(e.target.value)}
                placeholder="Ej. -20% PROMO, TENDENCIA"
                className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white text-sm focus:outline-none focus:border-cyan-500 transition-colors"
              />
            </div>
          </div>

          {/* Categoría y Unidad */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                Categoría (Opcional)
              </label>
              <div className="flex gap-2">
                <select
                  value={categoriaId}
                  onChange={(e) => setCategoriaId(e.target.value)}
                  className="flex-1 px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white text-sm focus:outline-none focus:border-cyan-500 transition-colors"
                >
                  <option value="">(Sin categoría asignada)</option>
                  {Array.isArray(listaCategorias) &&
                    listaCategorias.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.nombre}
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  onClick={() => setMostrarNuevaCat((v) => !v)}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-300 text-xs font-bold transition-colors flex items-center gap-1"
                  title="Agregar nueva categoría"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Nueva
                </button>
              </div>
              {mostrarNuevaCat && (
                <div className="mt-2 flex gap-2">
                  <input
                    type="text"
                    value={nuevaCatNombre}
                    onChange={(e) => setNuevaCatNombre(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleCrearCategoria();
                      }
                    }}
                    placeholder="Nombre de la nueva categoría"
                    className="flex-1 px-3 py-2 bg-slate-950 border border-cyan-500/40 rounded-lg text-white text-sm focus:outline-none focus:border-cyan-500"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={handleCrearCategoria}
                    disabled={guardandoCat || !nuevaCatNombre.trim()}
                    className="px-3 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold transition-colors disabled:opacity-50"
                  >
                    {guardandoCat ? "..." : "Guardar"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMostrarNuevaCat(false);
                      setNuevaCatNombre("");
                    }}
                    className="px-3 py-2 rounded-lg bg-slate-700 text-slate-300 text-xs font-bold"
                  >
                    ✕
                  </button>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                Unidad de Medida
              </label>
              <select
                value={unidadMedida}
                onChange={(e) => setUnidadMedida(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white text-sm focus:outline-none focus:border-cyan-500 transition-colors"
              >
                <option value="unidad">Unidad</option>
                <option value="kg">Kilogramo (kg)</option>
                <option value="g">Gramo (g)</option>
                <option value="litro">Litro (L)</option>
                <option value="ml">Mililitro (ml)</option>
              </select>
            </div>
          </div>

          {/* Descripción */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
              Descripción detallada
            </label>
            <textarea
              rows={3}
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              placeholder="Detalles del producto, especificaciones, disponibilidad por encargo..."
              className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white text-sm focus:outline-none focus:border-cyan-500 transition-colors"
            />
          </div>

          {/* Precios y Stock (Soporta comas y puntos) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-xl bg-slate-950/60 border border-slate-800">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                Precio USD ($) *
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-slate-400 font-bold text-sm">$</span>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={precioBase}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPrecioBase(val);
                    if (!editandoVes) {
                      const num = parseFloat(val.replace(",", "."));
                      if (!isNaN(num) && tasaBcv > 0) {
                        setPrecioVesInput((num * tasaBcv).toFixed(2));
                      }
                    }
                  }}
                  placeholder="0.00"
                  className="w-full pl-8 pr-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white font-mono text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                Equivalente Bs. (BCV)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-amber-400 font-bold text-sm">Bs.</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={precioVesInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPrecioVesInput(val);
                    const num = parseFloat(val.replace(",", "."));
                    if (!isNaN(num) && num > 0 && tasaBcv > 0) {
                      setPrecioBase((num / tasaBcv).toFixed(2));
                    }
                  }}
                  onFocus={() => setEditandoVes(true)}
                  onBlur={() => setEditandoVes(false)}
                  placeholder="0.00"
                  className="w-full pl-10 pr-3 py-2 bg-slate-900 border border-amber-500/40 rounded-lg text-amber-400 font-mono text-sm focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                Stock Disponible *
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                placeholder="10"
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white font-mono text-sm focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                Costo Compra USD ($)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={costoUsd}
                onChange={(e) => setCostoUsd(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-emerald-300 font-mono text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                Stock Mínimo (Alerta)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={stockMinimo}
                onChange={(e) => setStockMinimo(e.target.value)}
                placeholder="3"
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-amber-300 font-mono text-sm focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                Precio Mayor USD ($)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={precioMayorUsd}
                onChange={(e) => setPrecioMayorUsd(e.target.value)}
                placeholder="Opcional"
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-cyan-300 font-mono text-sm focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                Mín. Unidades Mayor
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={minCantidadMayor}
                onChange={(e) => setMinCantidadMayor(e.target.value)}
                placeholder="6"
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white font-mono text-sm focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                Variantes / Tallas reales (opcional, separadas por coma)
              </label>
              <input
                type="text"
                value={variantesTexto}
                onChange={(e) => setVariantesTexto(e.target.value)}
                placeholder="Dejar vacío si no aplica (ej. S, M, L o Negro, Blanco)"
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white text-sm focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          {/* Sección de Oferta */}
          <div className="p-4 rounded-xl bg-amber-950/20 border border-amber-500/20 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Tag className="w-4 h-4 text-amber-400" />
                <span className="text-sm font-semibold text-white">¿Producto en Oferta?</span>
              </div>
              <input
                type="checkbox"
                checked={enOferta}
                onChange={(e) => setEnOferta(e.target.checked)}
                className="w-4 h-4 text-amber-500 bg-slate-900 border-slate-700 rounded focus:ring-amber-400 cursor-pointer"
              />
            </div>

            {enOferta && (
              <div>
                <label className="block text-xs font-semibold text-amber-300 uppercase tracking-wider mb-1">
                  Precio Oferta USD ($)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-slate-400 font-bold text-sm">$</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={precioOferta}
                    onChange={(e) => setPrecioOferta(e.target.value)}
                    placeholder="Ej. 19.99"
                    className="w-full pl-8 pr-3 py-2 bg-slate-900 border border-amber-500/50 rounded-lg text-white font-mono text-sm focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>
            )}
          </div>

          {/* MULTIMEDIA: FOTO PRINCIPAL (SUBIDA DIRECTA O URL MANUAL) */}
          <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <span className="text-xs font-bold text-cyan-400 uppercase tracking-wider flex items-center gap-1.5">
                <ImageIcon className="w-4 h-4" />
                Imagen Principal del Producto
              </span>
              <div className="flex items-center gap-1 bg-slate-900 p-0.5 rounded-lg border border-slate-800 text-[11px]">
                <button
                  type="button"
                  onClick={() => setModoImagen("upload")}
                  className={`px-2 py-1 rounded-md transition-colors ${
                    modoImagen === "upload"
                      ? "bg-cyan-500 text-slate-950 font-bold"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  Subir desde PC
                </button>
                <button
                  type="button"
                  onClick={() => setModoImagen("url")}
                  className={`px-2 py-1 rounded-md transition-colors ${
                    modoImagen === "url"
                      ? "bg-cyan-500 text-slate-950 font-bold"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  Pegar URL
                </button>
              </div>
            </div>

            {modoImagen === "upload" ? (
              <div>
                <label className="relative flex flex-col items-center justify-center p-4 border-2 border-dashed border-slate-700 hover:border-cyan-500 rounded-xl cursor-pointer bg-slate-900/50 hover:bg-slate-900 transition-all text-center">
                  {subiendoImagen ? (
                    <div className="flex flex-col items-center py-2 text-cyan-400">
                      <Loader2 className="w-7 h-7 animate-spin mb-2" />
                      <span className="text-xs font-semibold">Subiendo imagen a Supabase Storage...</span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center py-1">
                      <UploadCloud className="w-8 h-8 text-cyan-400 mb-1.5" />
                      <span className="text-xs font-semibold text-white">
                        Haz clic aquí para seleccionar imagen desde tu computadora
                      </span>
                      <span className="text-[11px] text-slate-400 mt-0.5">
                        Formatos soportados: JPG, PNG, WEBP, GIF (Máx. 5 MB)
                      </span>
                    </div>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={subiendoImagen}
                    onChange={(e) => handleUploadArchivo(e, "imagen")}
                    className="hidden"
                  />
                </label>
              </div>
            ) : (
              <div className="relative">
                <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="url"
                  value={imagenUrl}
                  onChange={(e) => setImagenUrl(e.target.value)}
                  placeholder="https://images.unsplash.com/... o enlace directo de imagen"
                  className="w-full pl-10 pr-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:border-cyan-500"
                />
              </div>
            )}

            {/* Vista previa de la imagen cargada */}
            {imagenUrl && (
              <div className="flex items-center justify-between p-2.5 bg-slate-900/80 rounded-xl border border-slate-800">
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={imagenUrl}
                    alt="Vista previa"
                    className="w-12 h-12 object-cover rounded-lg border border-slate-700"
                    onError={() => {
                      showToast("No se pudo cargar la vista previa de la URL de imagen.", "error");
                    }}
                  />
                  <div>
                    <span className="text-xs font-semibold text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Imagen lista
                    </span>
                    <span className="text-[11px] text-slate-400 truncate max-w-xs block font-mono">
                      {imagenUrl}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setImagenUrl("")}
                  className="p-1.5 text-slate-400 hover:text-red-400 rounded-lg transition-colors"
                  title="Quitar imagen"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {/* MULTIMEDIA: VIDEO DEMOSTRATIVO (SUBIDA DIRECTA O URL MANUAL) */}
          <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <span className="text-xs font-bold text-cyan-400 uppercase tracking-wider flex items-center gap-1.5">
                <Film className="w-4 h-4" />
                Video Demostrativo (Opcional)
              </span>
              <div className="flex items-center gap-1 bg-slate-900 p-0.5 rounded-lg border border-slate-800 text-[11px]">
                <button
                  type="button"
                  onClick={() => setModoVideo("upload")}
                  className={`px-2 py-1 rounded-md transition-colors ${
                    modoVideo === "upload"
                      ? "bg-cyan-500 text-slate-950 font-bold"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  Subir desde PC
                </button>
                <button
                  type="button"
                  onClick={() => setModoVideo("url")}
                  className={`px-2 py-1 rounded-md transition-colors ${
                    modoVideo === "url"
                      ? "bg-cyan-500 text-slate-950 font-bold"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  Pegar URL
                </button>
              </div>
            </div>

            {modoVideo === "upload" ? (
              <div>
                <label className="relative flex flex-col items-center justify-center p-4 border-2 border-dashed border-slate-700 hover:border-cyan-500 rounded-xl cursor-pointer bg-slate-900/50 hover:bg-slate-900 transition-all text-center">
                  {subiendoVideo ? (
                    <div className="flex flex-col items-center py-2 text-cyan-400">
                      <Loader2 className="w-7 h-7 animate-spin mb-2" />
                      <span className="text-xs font-semibold">Subiendo video a Supabase Storage...</span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center py-1">
                      <UploadCloud className="w-8 h-8 text-cyan-400 mb-1.5" />
                      <span className="text-xs font-semibold text-white">
                        Haz clic aquí para seleccionar video desde tu computadora
                      </span>
                      <span className="text-[11px] text-slate-400 mt-0.5">
                        Formatos soportados: MP4, WebM (Hasta 50MB)
                      </span>
                    </div>
                  )}
                  <input
                    type="file"
                    accept="video/*"
                    disabled={subiendoVideo}
                    onChange={(e) => handleUploadArchivo(e, "video")}
                    className="hidden"
                  />
                </label>
              </div>
            ) : (
              <div className="relative">
                <Video className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="url"
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  placeholder="https://youtube.com/watch?v=... o enlace de video"
                  className="w-full pl-10 pr-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:border-cyan-500"
                />
              </div>
            )}

            {videoUrl && (
              <div className="flex items-center justify-between p-2.5 bg-slate-900/80 rounded-xl border border-slate-800">
                <div className="flex items-center gap-2 text-xs text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  <span className="font-semibold truncate max-w-xs">{videoUrl}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setVideoUrl("")}
                  className="p-1 text-slate-400 hover:text-red-400 rounded transition-colors"
                  title="Quitar video"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {/* Toggle Activo */}
          <div className="flex items-center justify-between pt-2">
            <span className="text-sm font-semibold text-slate-300">
              Estado en Catálogo: {activo ? "Visible para clientes" : "Oculto"}
            </span>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={activo}
                onChange={(e) => setActivo(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
            </label>
          </div>
        </form>

        {/* Sticky footer OUTSIDE the scrollable form, always above Android 3-button bar */}
        <div className="shrink-0 px-4 sm:px-6 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-3 border-t border-slate-800 bg-slate-900 flex items-center justify-between gap-3">
          <p className="text-xs text-slate-500">
            {saving
              ? "Guardando..."
              : producto
              ? "Editando producto existente"
              : "Nuevo producto"}
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2.5 rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800 text-sm font-medium transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="product-form"
              disabled={saving || subiendoImagen || subiendoVideo}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-600 hover:to-blue-700 text-white font-semibold text-sm shadow-lg active:scale-95 transition-all disabled:opacity-50"
            >
              {saving ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>{saving ? "Guardando..." : producto ? "Actualizar" : "Crear Producto"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
