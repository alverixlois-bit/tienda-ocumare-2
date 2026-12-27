"use client";

import React, { useState } from "react";
import { X, TrendingUp, Save } from "lucide-react";
import { actualizarTasaBCV } from "@/actions/config";

interface BcvRateModalProps {
  tasaActual: number;
  onClose: () => void;
  onSaved: (nuevaTasa: number) => void;
  showToast: (msg: string, type: "success" | "error" | "info") => void;
}

const MONTO_EJEMPLO = 20;

export function BcvRateModal({ tasaActual, onClose, onSaved, showToast }: BcvRateModalProps) {
  const [tasa, setTasa] = useState<string>(tasaActual > 0 ? tasaActual.toFixed(2) : "");
  const [guardando, setGuardando] = useState(false);

  const tasaNum = parseFloat(tasa.replace(",", ".")) || 0;
  const montoVes = tasaNum * MONTO_EJEMPLO;
  const abono50Ves = montoVes / 2;

  async function handleGuardar() {
    if (tasaNum <= 0 || !Number.isFinite(tasaNum)) {
      showToast("Ingresa una tasa válida mayor que 0", "error");
      return;
    }
    setGuardando(true);
    try {
      const res = await actualizarTasaBCV(tasaNum);
      if (!res.success || !res.tasa) {
        showToast(res.error || "Error al guardar la tasa BCV", "error");
        return;
      }

      try {
        localStorage.setItem("ocumare_tasa_bcv", String(res.tasa));
      } catch {}
      onSaved(res.tasa);
      onClose();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Error al guardar la tasa BCV", "error");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-sm bg-[#0B1320] border-t sm:border border-slate-700 rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden max-h-[100dvh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#064E3B] flex items-center justify-center">
              <TrendingUp className="w-4 h-4 text-[#84CC16]" />
            </div>
            <div>
              <span className="font-display font-bold text-sm text-white block">
                Actualizar Tasa BCV
              </span>
              <span className="text-[10px] text-slate-500">
                Sincronización en vivo con toda la tienda
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5 overflow-y-auto flex-1 min-h-0 space-y-5">
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-400 uppercase tracking-wider block">
              Tasa oficial Bs. por USD
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm font-mono font-bold">
                Bs.
              </span>
              <input
                type="text"
                inputMode="decimal"
                value={tasa}
                onChange={(e) => setTasa(e.target.value)}
                className="w-full pl-10 pr-4 py-3 bg-slate-900 border border-slate-700 rounded-xl text-white font-mono text-lg font-bold focus:outline-none focus:border-[#84CC16]"
                placeholder="896.12"
              />
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
              Vista previa — Producto ${MONTO_EJEMPLO} USD
            </span>
            <div className="flex justify-between items-center text-sm">
              <span className="text-slate-400">Total Bs.:</span>
              <span className="font-mono font-black text-white">
                Bs. {montoVes.toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
            <div className="flex justify-between items-center text-sm border-t border-slate-800 pt-2">
              <span className="text-[#84CC16] font-semibold">Abono 50%:</span>
              <span className="font-mono font-black text-[#84CC16]">
                Bs. {abono50Ves.toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleGuardar}
            disabled={guardando || tasaNum <= 0}
            className="w-full py-3.5 rounded-xl bg-[#84CC16] hover:bg-[#65A30D] disabled:bg-slate-800 disabled:text-slate-500 text-[#14532D] font-display font-black text-sm flex items-center justify-center gap-2 transition-all active:scale-95"
          >
            <Save className="w-4 h-4" />
            <span>
              {guardando ? "Guardando..." : `Fijar Bs. ${tasaNum.toFixed(2)} / USD`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
