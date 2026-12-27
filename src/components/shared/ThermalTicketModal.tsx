"use client";

import React, { useState, useEffect, useRef } from "react";
import { X, Printer, QrCode, Receipt } from "lucide-react";
import { formatoUSD } from "@/utils/currency";

export interface ThermalTicketItem {
  nombre: string;
  cantidad: number;
  precioUsd: number;
}

export interface ThermalTicketData {
  modo: "ticket" | "etiqueta";
  tiendaNombre?: string;
  numero?: string;
  fecha?: string;
  cliente?: string;
  metodoPago?: string;
  items?: ThermalTicketItem[];
  totalUsd?: number;
  totalSecundario?: string;
  // Para etiqueta QR/SKU
  sku?: string;
  productoNombre?: string;
  precioUsd?: number;
}

interface ThermalTicketModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: ThermalTicketData | null;
}

export function ThermalTicketModal({ isOpen, onClose, data }: ThermalTicketModalProps) {
  const [ancho, setAncho] = useState<"58mm" | "80mm">("80mm");
  const qrCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!isOpen || !data || !qrCanvasRef.current) return;
    const qrPayload =
      data.modo === "etiqueta"
        ? data.sku || data.productoNombre || "SKU"
        : `${data.numero || "TICKET"}|${data.totalUsd ?? 0}`;

    import("qrcode").then((QRCode) => {
      if (!qrCanvasRef.current) return;
      QRCode.toCanvas(qrCanvasRef.current, qrPayload, {
        width: ancho === "58mm" ? 96 : 120,
        margin: 1,
        color: { dark: "#000000", light: "#FFFFFF" },
      }).catch(() => {});
    });
  }, [isOpen, data, ancho]);

  if (!isOpen || !data) return null;

  const widthClass = ancho === "58mm" ? "max-w-[230px]" : "max-w-[310px]";

  return (
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full sm:max-w-md bg-slate-900 border-t sm:border border-slate-700 rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl max-h-[100dvh] flex flex-col">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            {data.modo === "etiqueta" ? (
              <QrCode className="w-5 h-5 text-[#84CC16]" />
            ) : (
              <Receipt className="w-5 h-5 text-[#84CC16]" />
            )}
            <h3 className="font-bold text-white text-sm">
              {data.modo === "etiqueta" ? "Etiqueta Térmica QR / SKU" : "Ticket Térmico"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-lg"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 min-h-0 space-y-4">
          {/* Selector 58mm / 80mm */}
          <div className="flex items-center justify-center gap-2">
            {(["58mm", "80mm"] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setAncho(w)}
                className={`px-4 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                  ancho === w
                    ? "bg-[#064E3B] text-[#84CC16] border-[#0D6E53]"
                    : "bg-slate-950 text-slate-400 border-slate-700"
                }`}
              >
                Papel {w}
              </button>
            ))}
          </div>

          {/* Vista previa imprimible */}
          <div
            id="thermal-print-area"
            className={`${widthClass} mx-auto bg-white text-black p-3 rounded-lg font-mono text-[11px] leading-tight shadow-md space-y-2`}
          >
            {data.modo === "etiqueta" ? (
              <div className="flex flex-col items-center text-center space-y-1.5">
                <span className="font-bold text-xs uppercase line-clamp-2">
                  {data.productoNombre || "Producto"}
                </span>
                <canvas ref={qrCanvasRef} className="mx-auto" />
                <span className="text-[10px] font-bold tracking-wider">
                  SKU: {data.sku || "N/A"}
                </span>
                <span className="text-sm font-black border-t border-dashed border-black pt-1 w-full">
                  {formatoUSD(data.precioUsd ?? 0)}
                </span>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="text-center border-b border-dashed border-black pb-1.5">
                  <div className="font-black text-xs uppercase">
                    {data.tiendaNombre || "Tienda Ocumare 2"}
                  </div>
                  <div className="text-[10px]">
                    {data.fecha || new Date().toLocaleString("es-VE")}
                  </div>
                  {data.numero && <div className="font-bold">#{data.numero}</div>}
                </div>

                {data.cliente && (
                  <div className="text-[10px]">
                    Cliente: <strong>{data.cliente}</strong>
                  </div>
                )}

                <div className="border-y border-dashed border-black py-1.5 space-y-1">
                  {(data.items || []).map((it, idx) => (
                    <div key={idx} className="flex justify-between gap-1">
                      <span className="truncate">
                        {it.cantidad}x {it.nombre}
                      </span>
                      <span className="shrink-0">
                        {formatoUSD(it.cantidad * it.precioUsd)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="space-y-0.5 text-right font-bold">
                  <div className="text-xs">TOTAL: {formatoUSD(data.totalUsd ?? 0)}</div>
                  {data.totalSecundario && (
                    <div className="text-[10px]">EQ: {data.totalSecundario}</div>
                  )}
                  {data.metodoPago && (
                    <div className="text-[10px] font-normal">Pago: {data.metodoPago}</div>
                  )}
                </div>

                <div className="flex flex-col items-center pt-1">
                  <canvas ref={qrCanvasRef} />
                  <span className="text-[9px] mt-1">¡Gracias por su compra!</span>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-3 border-t border-slate-800 bg-slate-900 flex justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-700 text-slate-300 text-xs font-bold"
          >
            Cerrar
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2 rounded-xl bg-[#84CC16] hover:bg-[#65A30D] text-[#14532D] font-black text-xs inline-flex items-center gap-1.5"
          >
            <Printer className="w-4 h-4" />
            Imprimir ({ancho})
          </button>
        </div>
      </div>
    </div>
  );
}
