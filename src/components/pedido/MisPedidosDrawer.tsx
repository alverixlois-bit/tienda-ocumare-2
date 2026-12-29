"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  X,
  Package,
  Search,
  MessageSquare,
  ExternalLink,
  Clock,
  Loader2,
  Trash2,
  ShoppingBag,
  ArrowRight,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  obtenerPedidosLocales,
  guardarPedidoLocal,
  eliminarPedidoLocal,
  PedidoLocalItem,
} from "@/lib/order-history";
import {
  buscarOrdenesPublicas,
  OrdenBusquedaPublica,
} from "@/services/orders.service";
import { formatoUSD } from "@/utils/currency";

interface MisPedidosDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

const ESTATUS_LABEL: Record<string, string> = {
  pendiente: "Pendiente",
  pendiente_abono: "Pendiente Abono",
  pendiente_validar: "Validando Pago",
  abono_verificado: "Abono Verificado",
  pagada: "Pagada",
  en_preparacion: "En Preparación",
  procesando: "Procesando",
  despachado: "Despachado",
  entregado: "Entregado",
  completada: "Completada",
};

export function MisPedidosDrawer({ isOpen, onClose }: MisPedidosDrawerProps) {
  const [pedidosLocales, setPedidosLocales] = useState<PedidoLocalItem[]>([]);
  const [consulta, setConsulta] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [resultados, setResultados] = useState<OrdenBusquedaPublica[] | null>(null);
  const [errorBusqueda, setErrorBusqueda] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setPedidosLocales(obtenerPedidosLocales());
    const onUpdated = () => setPedidosLocales(obtenerPedidosLocales());
    window.addEventListener("ocumare:pedidos-updated", onUpdated);
    return () => window.removeEventListener("ocumare:pedidos-updated", onUpdated);
  }, [isOpen]);

  async function handleBuscar(e: React.FormEvent) {
    e.preventDefault();
    const q = consulta.trim();
    if (!q) {
      setResultados(null);
      setErrorBusqueda(null);
      return;
    }
    if (q.length < 3) {
      setErrorBusqueda("Ingresa al menos 3 caracteres del código o tu número de teléfono.");
      return;
    }

    setBuscando(true);
    setErrorBusqueda(null);
    try {
      const supabase = createClient();
      const { data, error } = await buscarOrdenesPublicas(supabase, q);
      if (error) {
        setErrorBusqueda(error);
        setResultados([]);
      } else {
        setResultados(data);
      }
    } catch {
      setErrorBusqueda("No se pudo realizar la búsqueda en este momento.");
      setResultados([]);
    } finally {
      setBuscando(false);
    }
  }

  function guardarYAbrir(ord: OrdenBusquedaPublica) {
    guardarPedidoLocal({
      id: ord.id,
      codigo_orden: ord.codigo_orden,
      fecha: ord.fecha,
      total_usd: Number(ord.total_usd || 0),
      estatus: ord.estatus,
      updated_at: ord.updated_at,
    });
    onClose();
  }

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[75] flex justify-end bg-slate-950/60 backdrop-blur-sm animate-in fade-in">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 h-full shadow-2xl border-l border-slate-200 dark:border-slate-800 flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-stone-50 dark:bg-slate-900/90">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#064E3B] text-[#84CC16] flex items-center justify-center shrink-0">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-extrabold text-sm sm:text-base">
                Mis Pedidos y Chat P2P
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Historial guardado en este dispositivo + buscador
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
            aria-label="Cerrar Mis Pedidos"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Contenido */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Buscador por código de orden o teléfono */}
          <form onSubmit={handleBuscar} className="space-y-2">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
              Buscar orden por código o teléfono
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={consulta}
                  onChange={(e) => setConsulta(e.target.value)}
                  placeholder="Ej: ORD-475944 o 04121234567"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white focus:border-[#064E3B] dark:focus:border-[#84CC16] outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={buscando}
                className="px-4 py-2.5 rounded-xl bg-[#064E3B] hover:bg-[#043E2F] text-[#84CC16] font-bold text-xs flex items-center gap-1.5 shrink-0 disabled:opacity-60"
              >
                {buscando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                <span>Buscar</span>
              </button>
            </div>
            {errorBusqueda && (
              <p className="text-[11px] text-red-600 dark:text-red-400 font-medium">
                {errorBusqueda}
              </p>
            )}
          </form>

          {/* Resultados de búsqueda remota */}
          {resultados !== null && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Resultados ({resultados.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setResultados(null);
                    setConsulta("");
                  }}
                  className="text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 underline"
                >
                  Limpiar
                </button>
              </div>

              {resultados.length === 0 ? (
                <div className="p-4 rounded-2xl bg-stone-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 text-center">
                  No encontramos órdenes con ese código o teléfono. Verifica los datos e intenta nuevamente.
                </div>
              ) : (
                <div className="space-y-2">
                  {resultados.map((ord) => (
                    <Link
                      key={ord.id}
                      href={`/pedido/${ord.codigo_orden}`}
                      onClick={() => guardarYAbrir(ord)}
                      className="block p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/60 hover:border-[#064E3B] dark:hover:border-[#84CC16] transition-all"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-extrabold text-sm text-[#064E3B] dark:text-[#84CC16]">
                          #{ord.codigo_orden}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 uppercase">
                          {ESTATUS_LABEL[ord.estatus] || ord.estatus}
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                        <span>{ord.cliente_nombre || "Cliente"}</span>
                        <span className="font-mono font-bold">{formatoUSD(ord.total_usd)}</span>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Historial guardado en este dispositivo */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Pedidos en este dispositivo ({pedidosLocales.length})
              </span>
            </div>

            {pedidosLocales.length === 0 ? (
              <div className="p-6 rounded-2xl bg-stone-50 dark:bg-slate-950/60 border border-dashed border-slate-200 dark:border-slate-800 text-center space-y-2.5">
                <ShoppingBag className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Aún no hay pedidos guardados aquí
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Al realizar una compra o buscar tu orden arriba, aparecerá aquí con acceso directo a tu seguimiento y chat P2P.
                </p>
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#064E3B] text-[#84CC16] text-xs font-bold"
                >
                  <span>Explorar catálogo</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {pedidosLocales.map((ped) => (
                  <div
                    key={ped.codigo_orden}
                    className="p-3.5 rounded-2xl bg-stone-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <Link
                          href={`/pedido/${ped.codigo_orden}`}
                          onClick={onClose}
                          className="font-mono font-extrabold text-sm text-slate-900 dark:text-white hover:text-[#064E3B] dark:hover:text-[#84CC16]"
                        >
                          #{ped.codigo_orden}
                        </Link>
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          <Clock className="w-3 h-3" />
                          <span>{new Date(ped.fecha).toLocaleDateString("es-VE")}</span>
                          <span>•</span>
                          <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                            {formatoUSD(ped.total_usd)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 uppercase">
                          {ESTATUS_LABEL[ped.estatus] || ped.estatus}
                        </span>
                        <button
                          type="button"
                          onClick={() => eliminarPedidoLocal(ped.codigo_orden)}
                          className="p-1 text-slate-400 hover:text-red-500 transition-colors"
                          title="Quitar del historial"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <Link
                        href={`/pedido/${ped.codigo_orden}`}
                        onClick={onClose}
                        className="py-2 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-[#064E3B] dark:hover:border-[#84CC16] text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Ver Pedido</span>
                      </Link>
                      <Link
                        href={`/pedido/${ped.codigo_orden}#chat-p2p`}
                        onClick={onClose}
                        className="py-2 px-3 rounded-xl bg-[#064E3B] hover:bg-[#043E2F] text-[#84CC16] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Chat P2P</span>
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
