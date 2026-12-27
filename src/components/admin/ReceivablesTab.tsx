"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  CreditCard,
  Plus,
  RefreshCw,
  MessageCircle,
  DollarSign,
  X,
  CheckCircle2,
  Calendar,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useRealtimeStore } from "@/hooks/useRealtimeStore";
import { formatoUSD, formatoMonedaSecundaria } from "@/utils/currency";

interface CuentaCobrarRow {
  id: string;
  cliente_nombre: string;
  cliente_telefono: string | null;
  cliente_cedula: string | null;
  concepto: string;
  monto_total_usd: number;
  saldo_pendiente_usd: number;
  fecha_limite: string | null;
  estatus: "pendiente" | "parcial" | "pagada" | "vencida";
  notas: string | null;
  created_at: string;
}

interface ReceivablesTabProps {
  tasaBcv: number;
  monedaSecundaria?: string;
  tasasMonedas?: Record<string, number>;
  showToast: (msg: string, type: "success" | "error" | "info") => void;
}

export function ReceivablesTab({
  tasaBcv,
  monedaSecundaria = "VES",
  tasasMonedas,
  showToast,
}: ReceivablesTabProps) {
  const [cuentas, setCuentas] = useState<CuentaCobrarRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [filtro, setFiltro] = useState<"todas" | "pendientes" | "pagadas">("pendientes");

  // Modal nueva cuenta
  const [modalNueva, setModalNueva] = useState(false);
  const [clienteNombre, setClienteNombre] = useState("");
  const [clienteTelefono, setClienteTelefono] = useState("");
  const [clienteCedula, setClienteCedula] = useState("");
  const [concepto, setConcepto] = useState("");
  const [montoTotal, setMontoTotal] = useState("");
  const [fechaLimite, setFechaLimite] = useState("");
  const [guardando, setGuardando] = useState(false);

  // Modal abono
  const [cuentaAbono, setCuentaAbono] = useState<CuentaCobrarRow | null>(null);
  const [montoAbono, setMontoAbono] = useState("");
  const [metodoAbono, setMetodoAbono] = useState("efectivo_usd");
  const [referenciaAbono, setReferenciaAbono] = useState("");
  const [registrandoAbono, setRegistrandoAbono] = useState(false);

  const supabase = createClient();

  const cargarCuentas = useCallback(async () => {
    setLoading(true);
    const { data, error } = await (supabase as any)
      .from("cuentas_por_cobrar")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      showToast(`Error cargando cuentas por cobrar: ${error.message}`, "error");
    } else if (Array.isArray(data)) {
      setCuentas(
        data.map((c: any) => ({
          ...c,
          monto_total_usd: Number(c.monto_total_usd || 0),
          saldo_pendiente_usd: Number(c.saldo_pendiente_usd || 0),
        }))
      );
    }
    setLoading(false);
  }, [supabase, showToast]);

  useEffect(() => {
    cargarCuentas();
  }, [cargarCuentas]);

  useRealtimeStore("admin-cxc-realtime", [
    { table: "cuentas_por_cobrar" as any, onChange: () => { cargarCuentas(); } },
    { table: "abonos_cobrar" as any, onChange: () => { cargarCuentas(); } },
  ]);

  async function handleCrearCuenta(e: React.FormEvent) {
    e.preventDefault();
    const monto = parseFloat(montoTotal.replace(",", "."));
    if (!clienteNombre.trim() || !concepto.trim() || !Number.isFinite(monto) || monto <= 0) {
      showToast("Completa cliente, concepto y monto válido > 0", "error");
      return;
    }

    setGuardando(true);
    try {
      const { error } = await (supabase as any).from("cuentas_por_cobrar").insert({
        cliente_nombre: clienteNombre.trim(),
        cliente_telefono: clienteTelefono.trim() || null,
        cliente_cedula: clienteCedula.trim() || null,
        concepto: concepto.trim(),
        monto_total_usd: Number(monto.toFixed(2)),
        saldo_pendiente_usd: Number(monto.toFixed(2)),
        fecha_limite: fechaLimite || null,
        estatus: "pendiente",
      });

      if (error) throw error;

      showToast("Cuenta por cobrar registrada", "success");
      setModalNueva(false);
      setClienteNombre("");
      setClienteTelefono("");
      setClienteCedula("");
      setConcepto("");
      setMontoTotal("");
      setFechaLimite("");
      cargarCuentas();
    } catch (err: any) {
      showToast(err?.message || "No se pudo crear la cuenta", "error");
    } finally {
      setGuardando(false);
    }
  }

  async function handleRegistrarAbono(e: React.FormEvent) {
    e.preventDefault();
    if (!cuentaAbono) return;
    const abono = parseFloat(montoAbono.replace(",", "."));
    if (!Number.isFinite(abono) || abono <= 0) {
      showToast("Ingresa un monto de abono válido > 0", "error");
      return;
    }
    if (abono > cuentaAbono.saldo_pendiente_usd) {
      showToast("El abono supera el saldo pendiente", "error");
      return;
    }

    setRegistrandoAbono(true);
    try {
      const sb = supabase as any;
      const { data: authData } = await supabase.auth.getUser();

      const { error: abErr } = await sb.from("abonos_cobrar").insert({
        cuenta_id: cuentaAbono.id,
        monto_usd: Number(abono.toFixed(2)),
        metodo_pago: metodoAbono,
        referencia: referenciaAbono.trim() || null,
        admin_id: authData?.user?.id || null,
      });
      if (abErr) throw abErr;

      const nuevoSaldo = Math.max(0, Number((cuentaAbono.saldo_pendiente_usd - abono).toFixed(2)));
      const nuevoEstatus = nuevoSaldo <= 0 ? "pagada" : "parcial";

      const { error: updErr } = await sb
        .from("cuentas_por_cobrar")
        .update({ saldo_pendiente_usd: nuevoSaldo, estatus: nuevoEstatus })
        .eq("id", cuentaAbono.id);
      if (updErr) throw updErr;

      // Registrar ingreso real en caja POS
      await sb.from("finanzas_movimientos").insert({
        tipo: "ingreso",
        categoria: "abono_fiado",
        concepto: `Abono CxC: ${cuentaAbono.cliente_nombre} (${cuentaAbono.concepto})`,
        monto_usd: Number(abono.toFixed(2)),
        monto_ves: Number((abono * (tasaBcv || 0)).toFixed(2)),
        tasa_bcv_aplicada: tasaBcv || 0,
        metodo_pago: metodoAbono,
        referencia: referenciaAbono.trim() || null,
        admin_id: authData?.user?.id || null,
      });

      showToast(
        nuevoEstatus === "pagada" ? "Cuenta saldada por completo" : "Abono registrado en caja",
        "success"
      );
      setCuentaAbono(null);
      setMontoAbono("");
      setReferenciaAbono("");
      cargarCuentas();
    } catch (err: any) {
      showToast(err?.message || "Error registrando abono", "error");
    } finally {
      setRegistrandoAbono(false);
    }
  }

  function abrirWhatsAppCobro(c: CuentaCobrarRow) {
    const tel = (c.cliente_telefono || "").replace(/\D/g, "");
    if (tel.length < 7) {
      showToast("Este cliente no tiene teléfono válido para WhatsApp", "error");
      return;
    }
    const eq = formatoMonedaSecundaria(c.saldo_pendiente_usd, monedaSecundaria, tasasMonedas, tasaBcv);
    const fechaTxt = c.fecha_limite ? ` (Fecha límite: ${c.fecha_limite})` : "";
    const msg = `Hola ${c.cliente_nombre}, te recordamos tu saldo pendiente de ${formatoUSD(
      c.saldo_pendiente_usd
    )} (${eq}) por concepto de "${c.concepto}"${fechaTxt}.`;
    window.open(
      `https://api.whatsapp.com/send?phone=${tel}&text=${encodeURIComponent(msg)}`,
      "_blank",
      "noopener,noreferrer"
    );
  }

  const filtradas = cuentas.filter((c) => {
    if (filtro === "pendientes") return c.estatus !== "pagada";
    if (filtro === "pagadas") return c.estatus === "pagada";
    return true;
  });

  const totalPorCobrar = cuentas
    .filter((c) => c.estatus !== "pagada")
    .reduce((acc, c) => acc + c.saldo_pendiente_usd, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-[#84CC16]" />
            Cuentas por Cobrar / Fiados
          </h3>
          <p className="text-xs text-slate-400">
            Control de créditos, abonos parciales y recordatorios reales por WhatsApp.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={cargarCuentas}
            className="p-2.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-300 hover:text-white"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
          <button
            type="button"
            onClick={() => setModalNueva(true)}
            className="px-4 py-2.5 rounded-xl bg-[#84CC16] hover:bg-[#65A30D] text-[#14532D] font-black text-xs inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Nueva Cuenta
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800">
          <span className="text-xs text-slate-400 block">Por Cobrar Total</span>
          <span className="text-xl font-black text-amber-400">{formatoUSD(totalPorCobrar)}</span>
          <span className="text-[11px] text-slate-400 font-mono block">
            {formatoMonedaSecundaria(totalPorCobrar, monedaSecundaria, tasasMonedas, tasaBcv)}
          </span>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800">
          <span className="text-xs text-slate-400 block">Cuentas Activas</span>
          <span className="text-xl font-black text-white">
            {cuentas.filter((c) => c.estatus !== "pagada").length}
          </span>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800 col-span-2 sm:col-span-1">
          <span className="text-xs text-slate-400 block">Cuentas Saldadas</span>
          <span className="text-xl font-black text-emerald-400">
            {cuentas.filter((c) => c.estatus === "pagada").length}
          </span>
        </div>
      </div>

      {/* Filtros */}
      <div className="flex gap-2">
        {(["pendientes", "pagadas", "todas"] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFiltro(f)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold capitalize border ${
              filtro === f
                ? "bg-[#064E3B] text-[#84CC16] border-[#0D6E53]"
                : "bg-slate-900 text-slate-400 border-slate-800"
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {/* Lista */}
      {loading ? (
        <div className="py-12 text-center text-slate-400 text-sm">Cargando cuentas...</div>
      ) : filtradas.length === 0 ? (
        <div className="py-12 text-center bg-slate-900/40 border border-dashed border-slate-800 rounded-2xl text-slate-400 text-sm">
          No hay cuentas por cobrar en este filtro.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtradas.map((c) => (
            <div
              key={c.id}
              className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="font-bold text-white text-sm">{c.cliente_nombre}</h4>
                  <p className="text-xs text-slate-400">{c.concepto}</p>
                  {c.fecha_limite && (
                    <span className="text-[11px] text-amber-300 inline-flex items-center gap-1 mt-1">
                      <Calendar className="w-3 h-3" />
                      Límite: {c.fecha_limite}
                    </span>
                  )}
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                    c.estatus === "pagada"
                      ? "bg-emerald-500/15 text-emerald-300"
                      : c.estatus === "parcial"
                      ? "bg-cyan-500/15 text-cyan-300"
                      : "bg-amber-500/15 text-amber-300"
                  }`}
                >
                  {c.estatus}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800 text-xs">
                <div>
                  <span className="text-slate-500 block">Total</span>
                  <span className="font-bold text-white">{formatoUSD(c.monto_total_usd)}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Saldo Pendiente</span>
                  <span className="font-bold text-amber-400">
                    {formatoUSD(c.saldo_pendiente_usd)}
                  </span>
                </div>
              </div>

              {c.estatus !== "pagada" && (
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setCuentaAbono(c);
                      setMontoAbono(String(c.saldo_pendiente_usd));
                    }}
                    className="flex-1 py-2 rounded-xl bg-[#064E3B] hover:bg-[#0D6E53] text-[#84CC16] text-xs font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <DollarSign className="w-3.5 h-3.5" />
                    Registrar Abono
                  </button>
                  <button
                    type="button"
                    onClick={() => abrirWhatsAppCobro(c)}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-300 text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    Cobrar
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Modal Nueva Cuenta */}
      {modalNueva && (
        <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm">
          <div className="w-full sm:max-w-md bg-slate-900 border-t sm:border border-slate-700 rounded-t-3xl sm:rounded-2xl overflow-hidden max-h-[100dvh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <h4 className="font-bold text-white text-sm">Nueva Cuenta por Cobrar</h4>
              <button
                type="button"
                onClick={() => setModalNueva(false)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={handleCrearCuenta}
              className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5 overflow-y-auto space-y-3"
            >
              <input
                type="text"
                required
                value={clienteNombre}
                onChange={(e) => setClienteNombre(e.target.value)}
                placeholder="Nombre del cliente *"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={clienteTelefono}
                  onChange={(e) => setClienteTelefono(e.target.value)}
                  placeholder="Teléfono WhatsApp"
                  className="px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm"
                />
                <input
                  type="text"
                  value={clienteCedula}
                  onChange={(e) => setClienteCedula(e.target.value)}
                  placeholder="Cédula / RIF"
                  className="px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm"
                />
              </div>
              <input
                type="text"
                required
                value={concepto}
                onChange={(e) => setConcepto(e.target.value)}
                placeholder="Concepto / Productos fiados *"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={montoTotal}
                  onChange={(e) => setMontoTotal(e.target.value)}
                  placeholder="Monto USD *"
                  className="px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-sm"
                />
                <input
                  type="date"
                  value={fechaLimite}
                  onChange={(e) => setFechaLimite(e.target.value)}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={guardando}
                className="w-full py-3 rounded-xl bg-[#84CC16] text-[#14532D] font-black text-xs disabled:opacity-50"
              >
                {guardando ? "Guardando..." : "Guardar Cuenta"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal Registrar Abono */}
      {cuentaAbono && (
        <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm">
          <div className="w-full sm:max-w-md bg-slate-900 border-t sm:border border-slate-700 rounded-t-3xl sm:rounded-2xl overflow-hidden max-h-[100dvh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <h4 className="font-bold text-white text-sm">
                Registrar Abono — {cuentaAbono.cliente_nombre}
              </h4>
              <button
                type="button"
                onClick={() => setCuentaAbono(null)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={handleRegistrarAbono}
              className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5 overflow-y-auto space-y-3"
            >
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs flex justify-between">
                <span className="text-slate-400">Saldo pendiente actual:</span>
                <span className="font-bold text-amber-400">
                  {formatoUSD(cuentaAbono.saldo_pendiente_usd)}
                </span>
              </div>
              <input
                type="text"
                inputMode="decimal"
                required
                value={montoAbono}
                onChange={(e) => setMontoAbono(e.target.value)}
                placeholder="Monto del abono USD *"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-sm"
              />
              <select
                value={metodoAbono}
                onChange={(e) => setMetodoAbono(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm"
              >
                <option value="efectivo_usd">Efectivo USD</option>
                <option value="pago_movil">Pago Móvil</option>
                <option value="efectivo_ves">Efectivo Bs.</option>
                <option value="zelle">Zelle</option>
                <option value="punto">Punto de Venta</option>
              </select>
              <input
                type="text"
                value={referenciaAbono}
                onChange={(e) => setReferenciaAbono(e.target.value)}
                placeholder="Referencia (opcional)"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm"
              />
              <button
                type="submit"
                disabled={registrandoAbono}
                className="w-full py-3 rounded-xl bg-[#84CC16] text-[#14532D] font-black text-xs inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                {registrandoAbono ? "Registrando..." : "Confirmar Abono"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
