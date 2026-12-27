"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { Users, Search, RefreshCw, Phone, AlertCircle, ShoppingBag, Star, Check, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { listarOrdenes, consolidarClientesCRM, type ClienteResumenCRM } from "@/services/orders.service";
import { useRealtimeStore } from "@/hooks/useRealtimeStore";
import { formatoUSD } from "@/utils/currency";

interface CustomersTabProps {
  showToast: (msg: string, type: "success" | "error" | "info") => void;
}

export function CustomersTab({ showToast }: CustomersTabProps) {
  const [clientes, setClientes] = useState<ClienteResumenCRM[]>([]);
  const [resenasPendientes, setResenasPendientes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState("");

  const cargarClientes = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const supabase = createClient();
    const [{ data, error }, resenasRes] = await Promise.all([
      listarOrdenes(supabase),
      (supabase as any)
        .from("resenas")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50),
    ]);
    if (error) {
      setErrorMsg(error);
      showToast(`Error al cargar clientes CRM: ${error}`, "error");
    } else {
      setClientes(consolidarClientesCRM(data));
    }
    if (!resenasRes.error && Array.isArray(resenasRes.data)) {
      setResenasPendientes(resenasRes.data);
    }
    setLoading(false);
  }, [showToast]);

  useEffect(() => {
    cargarClientes();
  }, [cargarClientes]);

  useRealtimeStore("crm-clientes-realtime", [
    { table: "ordenes", onChange: () => { cargarClientes(); } },
    { table: "resenas", onChange: () => { cargarClientes(); } },
  ]);

  async function toggleAprobarResena(id: string, aprobada: boolean) {
    const supabase = createClient();
    const { error } = await (supabase as any)
      .from("resenas")
      .update({ aprobada })
      .eq("id", id);
    if (error) {
      showToast(`Error al moderar reseña: ${error.message}`, "error");
      return;
    }
    showToast(aprobada ? "Reseña aprobada y publicada" : "Reseña ocultada", "success");
    cargarClientes();
  }

  async function eliminarResena(id: string) {
    const supabase = createClient();
    const { error } = await (supabase as any).from("resenas").delete().eq("id", id);
    if (error) {
      showToast(`Error al eliminar reseña: ${error.message}`, "error");
      return;
    }
    showToast("Reseña eliminada", "info");
    cargarClientes();
  }

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return clientes;
    return clientes.filter(
      (c) =>
        c.nombre.toLowerCase().includes(q) ||
        c.cedula.toLowerCase().includes(q) ||
        c.telefono.toLowerCase().includes(q) ||
        c.ultimoPedidoCodigo.toLowerCase().includes(q)
    );
  }, [clientes, busqueda]);

  const totalPorCobrar = clientes.reduce((acc, c) => acc + c.saldoPendienteUsd, 0);
  const clientesConSaldo = clientes.filter((c) => c.saldoPendienteUsd > 0).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
            <Users className="w-5 h-5 text-[#84CC16]" />
            Clientes &amp; CRM Básico
          </h3>
          <p className="text-xs text-slate-400">
            Historial consolidado desde tus pedidos en tiempo real (abonos 50% y saldo pendiente).
          </p>
        </div>

        <button
          type="button"
          onClick={cargarClientes}
          className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Actualizar
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800">
          <span className="text-xs text-slate-400 block">Clientes Registrados</span>
          <span className="text-2xl font-black text-white mt-1 block">{clientes.length}</span>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800">
          <span className="text-xs text-slate-400 block">Con Saldo Pendiente</span>
          <span className="text-2xl font-black text-amber-400 mt-1 block">{clientesConSaldo}</span>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800">
          <span className="text-xs text-slate-400 block">Total por Cobrar</span>
          <span className="text-2xl font-black text-[#84CC16] mt-1 block">
            {formatoUSD(totalPorCobrar)}
          </span>
        </div>
      </div>

      {/* Búsqueda */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar por nombre, cédula, teléfono o código de orden..."
          className="w-full pl-10 pr-4 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-white text-sm focus:outline-none focus:border-[#84CC16]"
        />
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl bg-red-950/40 border border-red-500/40 text-red-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="py-16 text-center text-slate-400 text-sm">Cargando clientes...</div>
      ) : filtrados.length === 0 ? (
        <div className="py-16 text-center bg-slate-900/40 border border-dashed border-slate-800 rounded-2xl px-6">
          <Users className="w-10 h-10 text-slate-600 mx-auto mb-2" />
          <p className="text-sm font-semibold text-white">Sin clientes registrados aún</p>
          <p className="text-xs text-slate-400 mt-1">
            Los perfiles de clientes se generan automáticamente al recibir pedidos.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtrados.map((c) => {
            const phoneDigits = c.telefono.replace(/\D/g, "");
            return (
              <div
                key={c.clave}
                className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="font-bold text-white text-sm truncate">{c.nombre}</h4>
                    <p className="text-xs text-slate-400 font-mono">
                      C.I: {c.cedula} · Última orden: {c.ultimoPedidoCodigo}
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-slate-800 text-slate-200 text-[11px] font-bold shrink-0 inline-flex items-center gap-1">
                    <ShoppingBag className="w-3 h-3 text-[#84CC16]" />
                    {c.totalPedidos}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800 text-xs">
                  <div>
                    <span className="text-slate-500 block">Total</span>
                    <span className="font-bold text-white">{formatoUSD(c.totalGastadoUsd)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Abonado</span>
                    <span className="font-bold text-emerald-400">
                      {formatoUSD(c.totalAbonadoUsd)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Saldo</span>
                    <span
                      className={`font-bold ${
                        c.saldoPendienteUsd > 0 ? "text-amber-400" : "text-slate-400"
                      }`}
                    >
                      {formatoUSD(c.saldoPendienteUsd)}
                    </span>
                  </div>
                </div>

                {phoneDigits.length >= 7 && (
                  <a
                    href={`https://api.whatsapp.com/send?phone=${phoneDigits}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>Contactar {c.telefono}</span>
                  </a>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Moderación de Reseñas Reales */}
      <div className="pt-6 border-t border-slate-800 space-y-3">
        <h4 className="text-sm font-bold text-white flex items-center gap-2">
          <Star className="w-4 h-4 text-amber-400" />
          Moderación de Opiniones Reales ({resenasPendientes.length})
        </h4>
        {resenasPendientes.length === 0 ? (
          <p className="text-xs text-slate-500">
            No hay opiniones enviadas por clientes todavía.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {resenasPendientes.map((r) => (
              <div
                key={r.id}
                className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white">
                    {r.nombre_cliente} {r.ciudad ? `(${r.ciudad})` : ""}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      r.aprobada
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-amber-500/15 text-amber-300"
                    }`}
                  >
                    {r.aprobada ? "Publicada" : "Pendiente"}
                  </span>
                </div>
                <p className="text-xs text-slate-300">{r.comentario}</p>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => toggleAprobarResena(r.id, !r.aprobada)}
                    className="px-3 py-1.5 rounded-lg bg-[#064E3B] text-[#84CC16] text-[11px] font-bold inline-flex items-center gap-1"
                  >
                    <Check className="w-3 h-3" />
                    {r.aprobada ? "Ocultar" : "Aprobar"}
                  </button>
                  <button
                    type="button"
                    onClick={() => eliminarResena(r.id)}
                    className="p-1.5 rounded-lg bg-red-950/50 text-red-400 hover:text-red-300"
                    title="Eliminar reseña"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
