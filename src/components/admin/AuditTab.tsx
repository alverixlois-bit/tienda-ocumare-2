"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  History,
  Search,
  RefreshCw,
  AlertTriangle,
  User,
  Database,
  ShieldCheck,
  CheckCircle2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useRealtimeStore } from "@/hooks/useRealtimeStore";

export interface AuditoriaLogItem {
  id: string;
  usuario: string;
  admin_alias: string | null;
  accion: string;
  tabla: string;
  registro_id: string | null;
  detalles: any;
  created_at: string;
}

export interface ErrorSistemaItem {
  id: string;
  modulo: string;
  accion: string | null;
  mensaje: string;
  severidad: string;
  usuario_email: string | null;
  resuelto: boolean;
  created_at: string;
}

interface AuditTabProps {
  showToast: (msg: string, type: "success" | "error" | "info") => void;
}

export function AuditTab({ showToast }: AuditTabProps) {
  const [vista, setVista] = useState<"auditoria" | "errores">("auditoria");
  const [logs, setLogs] = useState<AuditoriaLogItem[]>([]);
  const [errores, setErrores] = useState<ErrorSistemaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filtroAccion, setFiltroAccion] = useState("todas");

  const supabase = createClient();

  const cargarTodo = useCallback(async () => {
    setLoading(true);
    try {
      const sb = supabase as any;
      const [audRes, errRes] = await Promise.all([
        sb
          .from("auditoria_logs")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(200),
        sb
          .from("errores_sistema")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(100),
      ]);

      if (audRes.error) {
        showToast(`Error al cargar auditoría: ${audRes.error.message}`, "error");
        setLogs([]);
      } else {
        const parsed: AuditoriaLogItem[] = (audRes.data || []).map((row: any) => {
          const det =
            typeof row.detalles === "string"
              ? (() => {
                  try {
                    return JSON.parse(row.detalles);
                  } catch {
                    return { mensaje: row.detalles };
                  }
                })()
              : row.detalles || {};

          return {
            id: String(row.id),
            usuario: row.usuario || "sistema",
            admin_alias: row.admin_alias || null,
            accion: row.accion || "evento",
            tabla: det?.tabla || "sistema",
            registro_id: det?.registro_id ? String(det.registro_id) : null,
            detalles: det,
            created_at: row.created_at,
          };
        });
        setLogs(parsed);
      }

      if (!errRes.error && Array.isArray(errRes.data)) {
        setErrores(errRes.data);
      }
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : "Error al cargar trazabilidad",
        "error"
      );
    } finally {
      setLoading(false);
    }
  }, [supabase, showToast]);

  useEffect(() => {
    cargarTodo();
  }, [cargarTodo]);

  useRealtimeStore("admin-auditoria-realtime", [
    { table: "auditoria_logs" as any, onChange: () => { cargarTodo(); } },
    { table: "errores_sistema" as any, onChange: () => { cargarTodo(); } },
  ]);

  const q = search.trim().toLowerCase();
  const logsFiltrados = logs.filter((log) => {
    if (filtroAccion !== "todas" && !log.accion.toLowerCase().includes(filtroAccion)) {
      return false;
    }
    if (!q) return true;
    return (
      log.usuario.toLowerCase().includes(q) ||
      (log.admin_alias || "").toLowerCase().includes(q) ||
      log.accion.toLowerCase().includes(q) ||
      log.tabla.toLowerCase().includes(q) ||
      JSON.stringify(log.detalles || {}).toLowerCase().includes(q)
    );
  });

  const erroresFiltrados = errores.filter((e) => {
    if (!q) return true;
    return (
      e.modulo.toLowerCase().includes(q) ||
      e.mensaje.toLowerCase().includes(q) ||
      (e.usuario_email || "").toLowerCase().includes(q)
    );
  });

  function badgeColor(accion: string) {
    const a = accion.toLowerCase();
    if (a.includes("login_fallido") || a.includes("denegado") || a.includes("elimin")) {
      return "bg-red-500/15 text-red-300 border-red-500/30";
    }
    if (a.includes("login") || a.includes("cread") || a.includes("activ")) {
      return "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";
    }
    if (a.includes("tasa_bcv") || a.includes("stock")) {
      return "bg-amber-500/15 text-amber-300 border-amber-500/30";
    }
    return "bg-cyan-500/15 text-cyan-300 border-cyan-500/30";
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
            <History className="w-5 h-5 text-[#84CC16]" />
            Auditoría &amp; Errores en Tiempo Real
          </h3>
          <p className="text-xs text-slate-400">
            Registro automático desde PostgreSQL (antes/después) y eventos de sesión de administradores.
          </p>
        </div>

        <button
          type="button"
          onClick={cargarTodo}
          className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Actualizar
        </button>
      </div>

      {/* Selector de vista */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setVista("auditoria")}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-colors ${
            vista === "auditoria"
              ? "bg-[#064E3B] text-[#84CC16] border-[#0D6E53]"
              : "bg-slate-900 text-slate-400 border-slate-800 hover:text-white"
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          Bitácora ({logs.length})
        </button>
        <button
          type="button"
          onClick={() => setVista("errores")}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-colors ${
            vista === "errores"
              ? "bg-red-950/70 text-red-300 border-red-500/40"
              : "bg-slate-900 text-slate-400 border-slate-800 hover:text-white"
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          Errores del Sistema ({errores.length})
        </button>
      </div>

      {/* Filtros */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por usuario, acción, tabla o detalle..."
            className="w-full pl-9 pr-4 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-white text-sm outline-none focus:border-[#84CC16]"
          />
        </div>
        {vista === "auditoria" && (
          <select
            value={filtroAccion}
            onChange={(e) => setFiltroAccion(e.target.value)}
            className="px-3 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-white text-xs outline-none focus:border-[#84CC16]"
          >
            <option value="todas">Todas las acciones</option>
            <option value="login">Inicios / cierres de sesión</option>
            <option value="tasa_bcv">Cambios de tasa BCV</option>
            <option value="stock">Cambios de stock</option>
            <option value="producto">Productos</option>
            <option value="orden">Pedidos / Órdenes</option>
            <option value="password">Recuperación de clave</option>
          </select>
        )}
      </div>

      {loading ? (
        <div className="py-12 text-center text-slate-400 text-sm">Cargando registros...</div>
      ) : vista === "auditoria" ? (
        logsFiltrados.length === 0 ? (
          <div className="py-12 text-center bg-slate-900/40 border border-dashed border-slate-800 rounded-2xl text-slate-400 text-sm">
            No hay eventos registrados con ese filtro.
          </div>
        ) : (
          <div className="space-y-2.5">
            {logsFiltrados.map((log) => (
              <div
                key={log.id}
                className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border ${badgeColor(
                        log.accion
                      )}`}
                    >
                      {log.accion}
                    </span>
                    <span className="text-xs text-slate-300 flex items-center gap-1 font-mono">
                      <User className="w-3 h-3 text-slate-500" />
                      {log.admin_alias ? `${log.admin_alias} · ` : ""}
                      {log.usuario}
                    </span>
                    <span className="text-[11px] text-slate-500 flex items-center gap-1">
                      <Database className="w-3 h-3" />
                      {log.tabla}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500 font-mono">
                    {new Date(log.created_at).toLocaleString("es-VE")}
                  </span>
                </div>

                <details className="text-[11px] text-slate-400">
                  <summary className="cursor-pointer hover:text-slate-200 font-semibold">
                    Ver detalle JSON (antes / después)
                  </summary>
                  <pre className="mt-2 p-3 rounded-xl bg-slate-950 border border-slate-800 overflow-x-auto text-[10px] text-slate-300 max-h-56">
                    {JSON.stringify(log.detalles, null, 2)}
                  </pre>
                </details>
              </div>
            ))}
          </div>
        )
      ) : erroresFiltrados.length === 0 ? (
        <div className="py-12 text-center bg-slate-900/40 border border-dashed border-slate-800 rounded-2xl text-emerald-400 text-sm flex flex-col items-center gap-2">
          <CheckCircle2 className="w-8 h-8" />
          <span>No se registran errores del sistema.</span>
        </div>
      ) : (
        <div className="space-y-2.5">
          {erroresFiltrados.map((err) => (
            <div
              key={err.id}
              className="p-4 rounded-2xl bg-red-950/20 border border-red-500/30 space-y-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="px-2 py-0.5 rounded-full bg-red-500/20 text-red-300 text-[10px] font-bold uppercase">
                  {err.modulo} · {err.severidad}
                </span>
                <span className="text-[11px] text-slate-500 font-mono">
                  {new Date(err.created_at).toLocaleString("es-VE")}
                </span>
              </div>
              <p className="text-xs text-red-200">{err.mensaje}</p>
              {err.usuario_email && (
                <p className="text-[11px] text-slate-400 font-mono">Usuario: {err.usuario_email}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
