"use client";

import React, { useState, useEffect } from "react";
import { X, ShoppingBag, ShieldCheck, Truck, Video, Ruler, Package } from "lucide-react";
import { ProductoRow } from "@/types/database.types";
import { formatoUSD, formatoVES, calcularAbono50 } from "@/utils/currency";
import { useCart } from "@/context/CartContext";

interface ProductDetailModalProps {
  producto: ProductoRow | null;
  isOpen: boolean;
  onClose: () => void;
  onAddToCart: (producto: ProductoRow) => void;
  tasaBcv: number;
}

/**
 * Obtiene ÚNICAMENTE las variantes reales definidas en la BD (`producto.variantes`).
 * Si el producto no tiene variantes registradas, devuelve [] y NO se muestra ningún selector falso.
 */
function obtenerVariantesReales(producto: ProductoRow): string[] {
  const raw = (producto as any)?.variantes;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((v: unknown) => (typeof v === "string" ? v.trim() : ""))
    .filter((v: string) => v.length > 0);
}

export function ProductDetailModal({
  producto,
  isOpen,
  onClose,
  onAddToCart,
  tasaBcv,
}: ProductDetailModalProps) {
  const { agregarProducto } = useCart();
  const [selectedImage, setSelectedImage] = useState<string>("");
  const [varianteSeleccionada, setVarianteSeleccionada] = useState<string>("");
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setSelectedImage("");
    setVarianteSeleccionada("");
    setImgError(false);
  }, [producto?.id, isOpen]);

  if (!isOpen || !producto) return null;

  const precioUsd = Number(
    producto.en_oferta && producto.precio_oferta
      ? producto.precio_oferta
      : producto.precio_usd ?? producto.precio_base
  );
  const precioVes = tasaBcv > 0 ? precioUsd * tasaBcv : 0;
  const abonoUsd = Number(calcularAbono50(precioUsd));
  const abonoVes = tasaBcv > 0 ? abonoUsd * tasaBcv : 0;

  const mainImage =
    selectedImage ||
    producto.imagen_url ||
    (Array.isArray(producto.imagenes) && producto.imagenes[0]) ||
    "";
  const mediaGallery =
    Array.isArray(producto.imagenes) && producto.imagenes.length > 0
      ? producto.imagenes
      : producto.imagen_url
      ? [producto.imagen_url]
      : [];

  const variantes = obtenerVariantesReales(producto);
  const requiereVariante = variantes.length > 0;
  const stockNum = Number(producto.stock ?? 0);
  const sinStock = stockNum <= 0;

  function handleAgregarAlCarrito() {
    if (sinStock || !producto) return;
    if (requiereVariante && !varianteSeleccionada) return;

    agregarProducto(
      varianteSeleccionada
        ? ({ ...producto, notas: `Variante: ${varianteSeleccionada}` } as any)
        : producto,
      1
    );
    onAddToCart(producto);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-6 bg-slate-900/70 backdrop-blur-sm animate-in fade-in">
      <div className="relative w-full sm:max-w-3xl bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border-t sm:border border-slate-200 overflow-hidden flex flex-col max-h-[100dvh] sm:max-h-[90dvh]">
        {/* Header */}
        <div className="px-5 sm:px-6 py-3.5 border-b border-slate-100 flex items-center justify-between bg-stone-50 shrink-0">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#84CC16]" />
            <span className="text-[11px] sm:text-xs font-bold text-slate-500 uppercase tracking-wider">
              Detalle del Producto
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-full bg-white hover:bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-900"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body con scroll y safe-area */}
        <div className="overflow-y-auto flex-1 min-h-0 p-4 sm:p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
          {/* Galería */}
          <div className="space-y-3">
            <div className="relative aspect-square rounded-2xl bg-stone-100 border border-slate-200 overflow-hidden flex items-center justify-center">
              {mainImage && !imgError ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={mainImage}
                  alt={producto.titulo || producto.nombre || "Producto"}
                  className="w-full h-full object-cover"
                  onError={() => setImgError(true)}
                />
              ) : (
                <div className="flex flex-col items-center justify-center text-slate-400">
                  <Package className="w-12 h-12 text-[#064E3B]/40 mb-2" />
                  <span className="text-xs font-semibold">Imagen próximamente</span>
                </div>
              )}

              <div className="absolute top-3 left-3 flex flex-col gap-1.5">
                {producto.en_oferta && (
                  <span className="px-2.5 py-1 rounded-xl bg-red-600 text-white font-display font-extrabold text-[10px] uppercase shadow-md">
                    En Oferta
                  </span>
                )}
                <span className="px-2.5 py-1 rounded-xl bg-[#064E3B] text-[#84CC16] font-display font-extrabold text-[10px] uppercase shadow-md">
                  Abono 50%
                </span>
              </div>
            </div>

            {mediaGallery.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                {mediaGallery.map((url, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setSelectedImage(url);
                      setImgError(false);
                    }}
                    className={`w-14 h-14 rounded-xl border-2 overflow-hidden shrink-0 ${
                      mainImage === url ? "border-[#064E3B]" : "border-slate-200 opacity-70"
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url} alt={`Vista ${idx + 1}`} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}

            {producto.video_url && (
              <div className="p-3 rounded-2xl bg-stone-50 border border-slate-200 flex items-center gap-2 text-xs text-slate-700">
                <Video className="w-4 h-4 text-[#064E3B]" />
                <span className="font-semibold">Video del producto</span>
                <a
                  href={producto.video_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-auto text-[#064E3B] font-bold underline"
                >
                  Ver
                </a>
              </div>
            )}
          </div>

          {/* Info + Precios + Variantes reales */}
          <div className="flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div>
                <h2 className="font-display font-extrabold text-xl sm:text-2xl text-slate-900 leading-tight">
                  {producto.titulo || producto.nombre}
                </h2>
                <div className="flex items-center gap-2 mt-1.5 text-xs text-slate-500">
                  <span
                    className={`flex items-center gap-1 font-semibold ${
                      sinStock ? "text-red-600" : "text-emerald-700"
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        sinStock ? "bg-red-500" : "bg-emerald-500"
                      }`}
                    />
                    {sinStock ? "Agotado" : `${stockNum} disponibles`}
                  </span>
                  {(producto as any).sku && (
                    <>
                      <span>•</span>
                      <span className="font-mono">SKU: {(producto as any).sku}</span>
                    </>
                  )}
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-gradient-to-br from-[#064E3B] to-[#0D6E53] text-white shadow-md space-y-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <span className="text-[11px] text-emerald-200 font-medium block">Precio Total</span>
                    <span className="font-display font-black text-2xl sm:text-3xl tracking-tight">
                      {formatoUSD(precioUsd)}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] text-emerald-200 font-medium block">
                      BCV {tasaBcv > 0 ? `(${tasaBcv.toFixed(2)})` : ""}
                    </span>
                    <span className="font-display font-extrabold text-base text-[#84CC16]">
                      {tasaBcv > 0 ? formatoVES(precioVes) : "—"}
                    </span>
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-white/10 border border-white/20 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-[#84CC16] text-[#14532D] font-extrabold text-[11px] flex items-center justify-center">
                      50%
                    </span>
                    <span className="font-bold text-white">Reserva hoy:</span>
                  </div>
                  <div className="text-right">
                    <span className="font-display font-black text-sm text-[#84CC16]">
                      {formatoUSD(abonoUsd)}
                    </span>
                    {tasaBcv > 0 && (
                      <span className="text-[10px] text-emerald-200 block">
                        ({formatoVES(abonoVes)})
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* SOLO se muestra si el producto tiene variantes reales en BD */}
              {requiereVariante && (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5">
                    <Ruler className="w-3.5 h-3.5 text-slate-500" />
                    <span className="text-xs font-bold text-slate-900">
                      Selecciona una variante
                    </span>
                    {!varianteSeleccionada && (
                      <span className="text-[9px] font-bold text-red-500 bg-red-50 border border-red-200 px-1.5 py-0.5 rounded-full">
                        Requerido
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {variantes.map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setVarianteSeleccionada(v)}
                        className={`min-w-[42px] h-10 px-3 rounded-xl border-2 font-display font-bold text-sm transition-all ${
                          varianteSeleccionada === v
                            ? "border-[#064E3B] bg-[#064E3B] text-[#84CC16]"
                            : "border-slate-200 bg-white text-slate-700 hover:border-[#064E3B]/50"
                        }`}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {producto.descripcion && (
                <div className="space-y-1">
                  <span className="text-xs font-bold text-slate-900 block">Descripción:</span>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {producto.descripcion}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600">
                <div className="p-2.5 rounded-xl bg-stone-50 border border-slate-200 flex items-center gap-2">
                  <Truck className="w-4 h-4 text-[#064E3B] shrink-0" />
                  <span>Zoom, MRW, Tealca</span>
                </div>
                <div className="p-2.5 rounded-xl bg-stone-50 border border-slate-200 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#064E3B] shrink-0" />
                  <span>Entrega con PIN</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleAgregarAlCarrito}
              disabled={sinStock || (requiereVariante && !varianteSeleccionada)}
              className={`w-full py-3.5 px-5 rounded-2xl font-display font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition-all ${
                sinStock || (requiereVariante && !varianteSeleccionada)
                  ? "bg-slate-200 text-slate-500 cursor-not-allowed"
                  : "bg-[#84CC16] hover:bg-[#65A30D] text-[#14532D] active:scale-95"
              }`}
            >
              <ShoppingBag className="w-4 h-4" />
              <span>
                {sinStock
                  ? "Producto agotado"
                  : requiereVariante && !varianteSeleccionada
                  ? "Selecciona una variante"
                  : "Agregar al Carrito · Abono 50%"}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
