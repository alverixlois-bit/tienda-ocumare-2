"use client";

import React, { useState, useEffect, useRef } from "react";
import { X, Share2, Copy, Check, Printer, ShieldCheck, Scissors, KeyRound } from "lucide-react";
import { formatoUSD, formatoVES } from "@/utils/currency";

interface DigitalReceiptModalProps {
  orden: {
    numero: string;
    cliente_nombre: string;
    cliente_telefono?: string | null;
    cliente_cedula?: string | null;
    metodo_entrega?: string | null;
    direccion_entrega?: string | null;
    total_usd: number;
    monto_inicial_usd: number;
    saldo_restante_usd: number;
    estado: string;
    created_at: string;
    referencia_pago?: string | null;
    guia_seguimiento?: string | null;
    pin_entrega?: string | null;
  };
  tasaBcv: number;
  onClose: () => void;
}

export function DigitalReceiptModal({ orden, tasaBcv, onClose }: DigitalReceiptModalProps) {
  const [copiado, setCopiado] = useState(false);
  const qrCanvasRef = useRef<HTMLCanvasElement>(null);

  const abonoUsd = orden.monto_inicial_usd || orden.total_usd / 2;
  const saldoUsd = orden.saldo_restante_usd ?? Math.max(0, orden.total_usd - abonoUsd);
  const fechaStr = new Date(orden.created_at).toLocaleDateString("es-VE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  useEffect(() => {
    if (!qrCanvasRef.current) return;
    const qrUrl = `${typeof window !== "undefined" ? window.location.origin : ""}/pedido/${orden.numero}`;
    import("qrcode").then((QRCode) => {
      QRCode.toCanvas(qrCanvasRef.current!, qrUrl, {
        width: 104,
        margin: 1,
        color: { dark: "#0F172A", light: "#FFFFFF" },
        errorCorrectionLevel: "M",
      }).catch(console.warn);
    });
  }, [orden.numero]);

  const shareText =
    `🧾 *COMPROBANTE DIGITAL — ENCARGOS BOUTIQUE*\n\n` +
    `📌 *Orden:* #${orden.numero}\n` +
    (orden.pin_entrega ? `🔐 *PIN Entrega:* ${orden.pin_entrega}\n` : "") +
    `👤 *Cliente:* ${orden.cliente_nombre}\n` +
    (orden.cliente_telefono ? `📱 *Tel:* ${orden.cliente_telefono}\n` : "") +
    (orden.metodo_entrega ? `🚚 *Modalidad:* ${orden.metodo_entrega.toUpperCase()}\n` : "") +
    (orden.guia_seguimiento ? `📦 *Guía:* ${orden.guia_seguimiento}\n` : "") +
    `\n💵 *Total Encargo:* ${formatoUSD(orden.total_usd)} (${formatoVES(orden.total_usd * tasaBcv)})\n` +
    `✅ *Abono 50%:* ${formatoUSD(abonoUsd)} (${formatoVES(abonoUsd * tasaBcv)})\n` +
    `⏳ *Saldo Contra Entrega:* ${formatoUSD(saldoUsd)} (${formatoVES(saldoUsd * tasaBcv)})\n` +
    `🏦 *Tasa Oficial BCV:* Bs. ${tasaBcv.toFixed(2)}\n\n` +
    `Rastrea tu encargo: ${typeof window !== "undefined" ? window.location.origin : ""}/pedido/${orden.numero}`;

  const handleCopiarTexto = () => {
    navigator.clipboard.writeText(shareText);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2500);
  };

  const handleWhatsAppShare = () => {
    const cleanPhone = (orden.cliente_telefono || "").replace(/\D/g, "");
    const waUrl = cleanPhone
      ? `https://api.whatsapp.com/send?phone=${cleanPhone.startsWith("58") ? cleanPhone : "58" + cleanPhone.replace(/^0/, "")}&text=${encodeURIComponent(shareText)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(shareText)}`;
    window.open(waUrl, "_blank");
  };

  return (
    <div className="print-receipt-backdrop fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto">
      <div className="print-receipt-sheet relative w-full sm:max-w-[540px] bg-white text-slate-900 rounded-t-3xl sm:rounded-2xl p-5 sm:p-7 shadow-2xl border-t sm:border border-slate-200 space-y-5 my-0 sm:my-6 max-h-[94dvh] overflow-y-auto print:max-h-none print:overflow-visible print:shadow-none print:border-0 print:p-0">
        {/* Handle móvil */}
        <div className="sm:hidden flex justify-center -mt-2 mb-1 print:hidden">
          <div className="w-10 h-1 rounded-full bg-slate-200" />
        </div>

        {/* Cabecera Editorial / Ejecutiva */}
        <div className="flex items-start justify-between gap-4 pb-4 border-b-2 border-slate-900">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#064E3B] text-[#84CC16] font-black text-xs">
                OB
              </span>
              <h2 className="font-display font-extrabold text-slate-950 text-base tracking-tight uppercase">
                Encargos Boutique
              </h2>
            </div>
            <p className="text-[11px] text-slate-500 font-medium">
              Comprobante Digital de Encargo · R.I.F. J-50291823-1
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="text-right">
              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 block">
                N.º Orden
              </span>
              <span className="font-mono font-black text-sm text-slate-950 tabular-nums">
                #{orden.numero}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="print:hidden w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors"
              aria-label="Cerrar comprobante"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Metadatos del Cliente & Entrega */}
        <div className="grid grid-cols-2 gap-x-6 gap-y-2.5 text-xs bg-slate-50/80 rounded-xl p-4 border border-slate-200/80 print:break-inside-avoid">
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block">
              Cliente Receptor
            </span>
            <span className="font-bold text-slate-950 block truncate">{orden.cliente_nombre}</span>
            {orden.cliente_cedula && (
              <span className="font-mono text-[11px] text-slate-500">{orden.cliente_cedula}</span>
            )}
          </div>

          <div className="text-right">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block">
              Emisión / Estatus
            </span>
            <span className="font-mono text-slate-800 font-semibold block">{fechaStr}</span>
            <span className="inline-block mt-0.5 px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 text-[10px] font-extrabold uppercase tracking-wider">
              {orden.estado.replace(/_/g, " ")}
            </span>
          </div>

          <div className="pt-2 border-t border-slate-200/70">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block">
              Teléfono
            </span>
            <span className="font-mono text-slate-800 font-medium">
              {orden.cliente_telefono || "No registrado"}
            </span>
          </div>

          <div className="pt-2 border-t border-slate-200/70 text-right">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block">
              Modalidad de Entrega
            </span>
            <span className="font-bold text-[#064E3B] uppercase">
              {orden.metodo_entrega || "Entrega Personal"}
            </span>
          </div>

          {orden.guia_seguimiento && (
            <div className="col-span-2 pt-2 border-t border-slate-200/70 flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                Guía de Despacho
              </span>
              <span className="font-mono font-bold text-slate-900">{orden.guia_seguimiento}</span>
            </div>
          )}
        </div>

        {/* Tabla Numérica Estricta */}
        <div className="rounded-xl border border-slate-200 overflow-hidden print:break-inside-avoid">
          <div className="bg-slate-900 text-white px-4 py-2 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
            <span>Concepto Financiero</span>
            <div className="flex items-center gap-6">
              <span className="w-20 text-right">USD ($)</span>
              <span className="w-28 text-right">VES (Bs.)</span>
            </div>
          </div>

          <div className="divide-y divide-slate-100 text-xs bg-white">
            <div className="px-4 py-2.5 flex items-center justify-between">
              <span className="font-medium text-slate-600">Total del Encargo</span>
              <div className="flex items-center gap-6 font-mono tabular-nums">
                <span className="w-20 text-right font-bold text-slate-900">
                  {formatoUSD(orden.total_usd)}
                </span>
                <span className="w-28 text-right text-slate-600">
                  {formatoVES(orden.total_usd * tasaBcv)}
                </span>
              </div>
            </div>

            <div className="px-4 py-2.5 flex items-center justify-between bg-emerald-50/60">
              <div>
                <span className="font-bold text-emerald-950 block">Abono Inicial</span>
                {orden.referencia_pago && (
                  <span className="text-[10px] font-mono text-emerald-700">
                    Ref: {orden.referencia_pago}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-6 font-mono tabular-nums">
                <span className="w-20 text-right font-extrabold text-emerald-800">
                  {formatoUSD(abonoUsd)}
                </span>
                <span className="w-28 text-right font-semibold text-emerald-800">
                  {formatoVES(abonoUsd * tasaBcv)}
                </span>
              </div>
            </div>

            <div className="px-4 py-2.5 flex items-center justify-between bg-amber-50/50">
              <span className="font-bold text-amber-950">Saldo Contra Entrega</span>
              <div className="flex items-center gap-6 font-mono tabular-nums">
                <span className="w-20 text-right font-extrabold text-amber-900">
                  {formatoUSD(saldoUsd)}
                </span>
                <span className="w-28 text-right font-semibold text-amber-900">
                  {formatoVES(saldoUsd * tasaBcv)}
                </span>
              </div>
            </div>
          </div>

          <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[10px] font-mono text-slate-500">
            <span>Tasa Oficial BCV Fijada</span>
            <span className="font-bold text-slate-800">Bs. {tasaBcv.toFixed(2)} / USD</span>
          </div>
        </div>

        {/* Bloque Integrado QR + Código + PIN */}
        <div className="p-4 rounded-xl bg-slate-950 text-white flex items-center justify-between gap-4 print:break-inside-avoid">
          <div className="space-y-2 flex-1 min-w-0">
            <div className="flex items-center gap-1.5 text-[10px] text-[#84CC16] font-bold uppercase tracking-widest">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Verificación Oficial</span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div>
                <span className="text-[10px] text-slate-400 block uppercase">Orden</span>
                <span className="font-mono font-black text-sm text-white">#{orden.numero}</span>
              </div>
              {orden.pin_entrega && (
                <div className="px-2.5 py-1 rounded-lg bg-white/10 border border-white/15">
                  <span className="text-[9px] text-emerald-300 uppercase font-bold flex items-center gap-1">
                    <KeyRound className="w-2.5 h-2.5" />
                    PIN Entrega
                  </span>
                  <span className="font-mono font-black text-sm tracking-widest text-[#84CC16]">
                    {orden.pin_entrega}
                  </span>
                </div>
              )}
            </div>

            <p className="text-[10px] text-slate-400 leading-snug">
              Escanea el QR para consultar el estatus en tiempo real o validar la autenticidad del despacho.
            </p>
          </div>

          <div className="w-24 h-24 bg-white p-1.5 rounded-xl shrink-0 flex items-center justify-center shadow">
            <canvas ref={qrCanvasRef} className="w-full h-full rounded" />
          </div>
        </div>

        {/* Talón de Despacho listo para corte sin recortes */}
        <div className="pt-2 print:break-inside-avoid">
          <div className="flex items-center gap-2 text-[10px] font-mono text-slate-400 mb-2">
            <Scissors className="w-3.5 h-3.5 shrink-0" />
            <div className="flex-1 border-t-2 border-dashed border-slate-300" />
            <span className="uppercase tracking-wider">Talón de Despacho</span>
            <div className="flex-1 border-t-2 border-dashed border-slate-300" />
          </div>

          <div className="rounded-xl p-3.5 border-2 border-slate-300 bg-stone-50 text-slate-900 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-black text-sm text-slate-950">#{orden.numero}</span>
              <span className="font-mono text-[10px] bg-slate-900 text-white font-bold px-2 py-0.5 rounded uppercase">
                {orden.metodo_entrega || "Despacho"}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div>
                <span className="text-slate-500 block text-[10px]">Destinatario:</span>
                <strong className="text-slate-950">{orden.cliente_nombre}</strong>
              </div>
              <div className="text-right">
                <span className="text-slate-500 block text-[10px]">Destino / Punto:</span>
                <strong className="text-slate-950">
                  {orden.direccion_entrega || "Punto de entrega"}
                </strong>
              </div>
            </div>
          </div>
        </div>

        {/* Acciones (ocultas al imprimir) */}
        <div className="grid grid-cols-3 gap-2 pt-1 print:hidden">
          <button
            type="button"
            onClick={handleWhatsAppShare}
            className="py-2.5 px-2 rounded-xl bg-[#25D366] hover:bg-[#20BD5A] text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-all shadow-sm"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>WhatsApp</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="py-2.5 px-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-all"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimir / PDF</span>
          </button>
          <button
            type="button"
            onClick={handleCopiarTexto}
            className="py-2.5 px-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center gap-1.5 transition-all"
          >
            {copiado ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>{copiado ? "Copiado" : "Copiar"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
