"use client";

import React, { useState, useEffect } from "react";
import { ShoppingBag, Video, Check, Package, Flame, AlertCircle, Eye } from "lucide-react";
import { ProductoRow } from "@/types/database.types";
import {
  formatoUSD,
  formatoMonedaSecundaria,
  sanitizarNumero,
  calcularAbono50,
  type TasasMonedasMap,
} from "@/utils/currency";
import { useCart } from "@/context/CartContext";

interface ProductCardProps {
  producto: ProductoRow;
  tasaBcv: number;
  monedaSecundaria?: string;
  tasasMonedas?: TasasMonedasMap;
  onOpenVideo?: (videoUrl: string, titulo: string) => void;
  onSelectProducto?: (producto: ProductoRow) => void;
}

export function ProductCard({
  producto,
  tasaBcv,
  monedaSecundaria = "VES",
  tasasMonedas,
  onOpenVideo,
  onSelectProducto,
}: ProductCardProps) {
  const { agregarProducto } = useCart();
  const [agregadoAnim, setAgregadoAnim] = useState(false);
  const [imgError, setImgError] = useState(false);

  const tituloMostrar = producto.titulo || producto.nombre || "Producto por encargo";
  const imagenMostrar = (
    producto.imagen_url ||
    (Array.isArray(producto.imagenes) && producto.imagenes[0]) ||
    ""
  ).trim();

  useEffect(() => {
    setImgError(false);
  }, [imagenMostrar]);

  const precioBaseNum = sanitizarNumero(producto.precio_base ?? producto.precio_usd, 0);
  const precioOfertaNum = producto.precio_oferta
    ? sanitizarNumero(producto.precio_oferta, 0)
    : null;

  const precioFinalUsd =
    producto.en_oferta && precioOfertaNum !== null && precioOfertaNum > 0
      ? precioOfertaNum
      : precioBaseNum;

  const textoSecundario = formatoMonedaSecundaria(
    precioFinalUsd,
    monedaSecundaria,
    tasasMonedas,
    tasaBcv
  );
  const abonoUsd = calcularAbono50(precioFinalUsd);
  const precioMayorUsd = Number((producto as any).precio_mayor_usd || 0);
  const minMayor = Number((producto as any).min_cantidad_mayor || 6);

  const stockNum = parseFloat(producto.stock ? producto.stock.toString() : "0");
  const pocoStock = stockNum > 0 && stockNum <= 3;
  const sinStock = stockNum <= 0;

  function handleAgregar(e: React.MouseEvent) {
    e.stopPropagation();
    if (sinStock) return;
    agregarProducto(producto, 1);
    setAgregadoAnim(true);
    setTimeout(() => setAgregadoAnim(false), 1200);
  }

  return (
    <article
      onClick={() => onSelectProducto?.(producto)}
      className="group relative flex flex-col h-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 hover:border-[#064E3B]/40 dark:hover:border-[#84CC16]/50 transition-all duration-300 overflow-hidden shadow-sm hover:shadow-lg cursor-pointer"
    >
      {/* Imagen estandarizada aspect-square */}
      <div className="relative aspect-square w-full bg-stone-100 dark:bg-slate-800 overflow-hidden flex items-center justify-center shrink-0">
        {imagenMostrar && !imgError ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imagenMostrar}
            alt={tituloMostrar}
            loading="lazy"
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            onError={() => setImgError(true)}
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-stone-100 to-stone-200/70 text-slate-400 px-3 text-center">
            <div className="w-12 h-12 rounded-2xl bg-white/80 border border-slate-200 flex items-center justify-center mb-2 shadow-xs">
              <Package className="w-6 h-6 text-[#064E3B]/50" />
            </div>
            <span className="text-[11px] font-semibold text-slate-500 leading-tight">
              Imagen próximamente
            </span>
          </div>
        )}

        {/* Badges */}
        <div className="absolute top-2.5 left-2.5 flex flex-col gap-1 z-10">
          {producto.en_oferta ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-extrabold bg-red-600 text-white shadow-sm uppercase tracking-wider">
              <Flame className="w-3 h-3 fill-current" />
              Oferta
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-extrabold bg-[#064E3B] text-[#84CC16] shadow-sm uppercase tracking-wider">
              Encargo
            </span>
          )}

          {pocoStock && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-amber-400 text-slate-950 shadow-sm">
              <AlertCircle className="w-3 h-3" />
              Últimas {stockNum}
            </span>
          )}
        </div>

        {/* Video preview */}
        {producto.video_url && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenVideo?.(producto.video_url!, tituloMostrar);
            }}
            className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-xl bg-slate-900/80 hover:bg-[#064E3B] text-white transition-colors shadow-md flex items-center gap-1 text-[10px] font-bold backdrop-blur-sm"
            title="Ver video demostrativo"
          >
            <Video className="w-3 h-3 text-[#84CC16]" />
            <span>Video</span>
          </button>
        )}

        {/* Quick View */}
        <div className="absolute inset-x-0 bottom-2.5 flex justify-center opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
          <span className="px-3 py-1 rounded-full bg-white/95 border border-slate-200 text-slate-800 text-[11px] font-bold flex items-center gap-1 shadow-md">
            <Eye className="w-3 h-3 text-[#064E3B]" />
            Ver detalles
          </span>
        </div>
      </div>

      {/* Información y acciones alineadas */}
      <div className="p-3 sm:p-4 flex flex-col flex-1">
        <div className="min-h-[2.75rem] sm:min-h-[3.25rem]">
          <h3 className="font-display font-bold text-xs sm:text-sm text-slate-900 dark:text-slate-100 line-clamp-2 group-hover:text-[#064E3B] dark:group-hover:text-[#84CC16] transition-colors leading-snug">
            {tituloMostrar}
          </h3>
          {producto.descripcion && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
              {producto.descripcion}
            </p>
          )}
        </div>

        {/* Pricing + Botón siempre alineados al fondo */}
        <div className="mt-auto pt-3 space-y-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-baseline justify-between gap-1.5 flex-wrap">
            <span className="font-display font-black text-base sm:text-lg text-slate-900 dark:text-white">
              {formatoUSD(precioFinalUsd)}
            </span>
            <span className="font-mono font-bold text-[10px] sm:text-[11px] text-amber-700 dark:text-amber-400">
              {textoSecundario}
            </span>
          </div>

          {precioMayorUsd > 0 && (
            <div className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 flex items-center justify-between">
              <span>Mayor ({minMayor}+ uds):</span>
              <span className="font-mono font-bold">{formatoUSD(precioMayorUsd)}</span>
            </div>
          )}

          <div className="px-2.5 py-1.5 rounded-xl bg-[#84CC16]/15 border border-[#84CC16]/30 flex items-center justify-between text-[11px]">
            <span className="font-semibold text-[#14532D] dark:text-lime-300">Abono 50%</span>
            <span className="font-display font-black text-[#14532D] dark:text-lime-300">
              {formatoUSD(abonoUsd)}
            </span>
          </div>

          <button
            type="button"
            onClick={handleAgregar}
            disabled={sinStock}
            className={`w-full min-h-[40px] py-2 px-3 rounded-xl font-display font-black text-xs flex items-center justify-center gap-1.5 transition-all ${
              sinStock
                ? "bg-slate-100 text-slate-400 cursor-not-allowed"
                : agregadoAnim
                ? "bg-[#064E3B] text-[#84CC16]"
                : "bg-[#84CC16] hover:bg-[#65A30D] text-[#14532D] active:scale-95"
            }`}
          >
            {sinStock ? (
              <span>Agotado</span>
            ) : agregadoAnim ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>¡Agregado!</span>
              </>
            ) : (
              <>
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>Abonar 50%</span>
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  );
}
