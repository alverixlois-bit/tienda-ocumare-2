"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  ScanBarcode,
  ShoppingCart,
  Trash2,
  Printer,
  Lock,
  CheckCircle2,
  Plus,
  Minus,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { listarProductos } from "@/services/catalog.service";
import { registrarMovimientoCajaAction } from "@/actions/orders";
import { BarcodeScannerModal } from "@/components/shared/BarcodeScannerModal";
import { ThermalTicketModal, type ThermalTicketData } from "@/components/shared/ThermalTicketModal";
import { formatoUSD, formatoMonedaSecundaria } from "@/utils/currency";
import type { ProductoRow } from "@/types/database.types";

interface PosQuickToolsProps {
  tasaBcv: number;
  monedaSecundaria?: string;
  tasasMonedas?: Record<string, number>;
  movimientosHoy: { tipo: "ingreso" | "egreso"; monto_usd: number; monto_ves: number; metodo_pago: string; created_at: string }[];
  onVentaRegistrada: () => void;
  showToast: (msg: string, type: "success" | "error" | "info") => void;
}

interface PosCartLine {
  producto: ProductoRow;
  cantidad: number;
}

export function PosQuickTools({
  tasaBcv,
  monedaSecundaria = "VES",
  tasasMonedas,
  movimientosHoy,
  onVentaRegistrada,
  showToast,
}: PosQuickToolsProps) {
  const [productos, setProductos] = useState<ProductoRow[]>([]);
  const [carrito, setCarrito] = useState<PosCartLine[]>([]);
  const [clientePos, setClientePos] = useState("");
  const [metodoPos, setMetodoPos] = useState("efectivo_usd");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [busquedaPos, setBusquedaPos] = useState("");
  const [procesandoVenta, setProcesandoVenta] = useState(false);
  const [ticketData, setTicketData] = useState<ThermalTicketData | null>(null);

  // Cierre de caja diario
  const [cierreAbierto, setCierreAbierto] = useState(false);
  const [contadoPagoMovil, setContadoPagoMovil] = useState("0");
  const [contadoEfectivoUsd, setContadoEfectivoUsd] = useState("0");
  const [contadoEfectivoVes, setContadoEfectivoVes] = useState("0");
  const [contadoZelle, setContadoZelle] = useState("0");
  const [contadoPunto, setContadoPunto] = useState("0");
  const [obsCierre, setObsCierre] = useState("");
  const [guardandoCierre, setGuardandoCierre] = useState(false);

  const cargarProductos = useCallback(async () => {
    const supabase = createClient();
    const { data } = await listarProductos(supabase, { soloActivos: false });
    setProductos(data);
  }, []);

  useEffect(() => {
    cargarProductos();
  }, [cargarProductos]);

  function calcularPrecioUnitario(prod: ProductoRow, cantidad: number): { precio: number; esMayor: boolean } {
    const pAny = prod as any;
    const minMayor = Number(pAny.min_cantidad_mayor || 6);
    const precioMayor = Number(pAny.precio_mayor_usd || 0);
    if (precioMayor > 0 && cantidad >= minMayor) {
      return { precio: precioMayor, esMayor: true };
    }
    const base =
      prod.en_oferta && prod.precio_oferta
        ? Number(prod.precio_oferta)
        : Number(prod.precio_usd ?? prod.precio_base ?? 0);
    return { precio: base, esMayor: false };
  }

  function agregarAlPos(prod: ProductoRow) {
    const stockActual = Number(prod.stock || 0);
    if (stockActual <= 0) {
      showToast(`"${prod.nombre}" está agotado`, "error");
      return;
    }
    setCarrito((prev) => {
      const idx = prev.findIndex((i) => i.producto.id === prod.id);
      if (idx >= 0) {
        const nextQty = Math.min(stockActual, prev[idx].cantidad + 1);
        return prev.map((it, i) => (i === idx ? { ...it, cantidad: nextQty } : it));
      }
      return [...prev, { producto: prod, cantidad: 1 }];
    });
  }

  function handleCodigoDetectado(codigo: string) {
    const q = codigo.trim().toLowerCase();
    const encontrado = productos.find(
      (p) =>
        String((p as any).sku || "").trim().toLowerCase() === q ||
        p.id.toLowerCase() === q ||
        (p.nombre || "").toLowerCase().includes(q)
    );
    if (!encontrado) {
      showToast(`No se encontró ningún producto con código "${codigo}"`, "error");
      return;
    }
    agregarAlPos(encontrado);
    showToast(`Agregado: ${encontrado.nombre}`, "success");
  }

  const totalPosUsd = carrito.reduce((acc, line) => {
    const { precio } = calcularPrecioUnitario(line.producto, line.cantidad);
    return acc + precio * line.cantidad;
  }, 0);

  async function finalizarVentaPos() {
    if (carrito.length === 0) return;
    setProcesandoVenta(true);
    try {
      const supabase = createClient();
      const sb = supabase as any;

      for (const line of carrito) {
        const stockActual = Number(line.producto.stock || 0);
        const nuevoStock = Math.max(0, stockActual - line.cantidad);
        await sb
          .from("productos")
          .update({ stock: nuevoStock, updated_at: new Date().toISOString() })
          .eq("id", line.producto.id);
      }

      const resumenItems = carrito
        .map((l) => `${l.cantidad}x ${l.producto.nombre}`)
        .join(", ");

      const res = await registrarMovimientoCajaAction({
        tipo: "ingreso",
        montoUsd: Number(totalPosUsd.toFixed(2)),
        montoVes: Number((totalPosUsd * (tasaBcv || 0)).toFixed(2)),
        metodoPago: metodoPos,
        concepto: `Venta POS${clientePos.trim() ? ` (${clientePos.trim()})` : ""}: ${resumenItems}`,
        categoria: "venta_mostrador",
        tasaBcvAplicada: tasaBcv || 0,
      });

      if (!res.success) throw new Error(res.error);

      setTicketData({
        modo: "ticket",
        numero: `POS-${Date.now().toString().slice(-6)}`,
        cliente: clientePos.trim() || "Cliente Mostrador",
        metodoPago: metodoPos,
        items: carrito.map((l) => ({
          nombre: l.producto.nombre || l.producto.titulo || "Producto",
          cantidad: l.cantidad,
          precioUsd: calcularPrecioUnitario(l.producto, l.cantidad).precio,
        })),
        totalUsd: totalPosUsd,
        totalSecundario: formatoMonedaSecundaria(totalPosUsd, monedaSecundaria, tasasMonedas, tasaBcv),
      });

      setCarrito([]);
      setClientePos("");
      await cargarProductos();
      onVentaRegistrada();
      showToast("Venta POS registrada y stock descontado", "success");
    } catch (err: any) {
      showToast(err?.message || "Error procesando venta POS", "error");
    } finally {
      setProcesandoVenta(false);
    }
  }

  // Totales esperados hoy para Cierre de Caja
  const hoyIso = new Date().toISOString().slice(0, 10);
  const movsHoy = movimientosHoy.filter(
    (m) => m.tipo === "ingreso" && String(m.created_at || "").slice(0, 10) === hoyIso
  );
  const sumMetodo = (met: string) =>
    movsHoy.filter((m) => m.metodo_pago === met).reduce((a, m) => a + m.monto_usd, 0);

  const espPagoMovil = sumMetodo("pago_movil");
  const espEfectivoUsd = sumMetodo("efectivo_usd") + sumMetodo("efectivo");
  const espEfectivoVesUsd = sumMetodo("efectivo_ves");
  const espZelle = sumMetodo("zelle");
  const espPunto = sumMetodo("punto");
  const totalEsperadoUsd = espPagoMovil + espEfectivoUsd + espEfectivoVesUsd + espZelle + espPunto;

  const contadoVesUsd =
    tasaBcv > 0 ? (parseFloat(contadoEfectivoVes.replace(",", ".")) || 0) / tasaBcv : 0;
  const totalContadoUsd =
    (parseFloat(contadoPagoMovil.replace(",", ".")) || 0) +
    (parseFloat(contadoEfectivoUsd.replace(",", ".")) || 0) +
    contadoVesUsd +
    (parseFloat(contadoZelle.replace(",", ".")) || 0) +
    (parseFloat(contadoPunto.replace(",", ".")) || 0);
  const diferenciaUsd = Number((totalContadoUsd - totalEsperadoUsd).toFixed(2));

  async function guardarCierreCaja(e: React.FormEvent) {
    e.preventDefault();
    setGuardandoCierre(true);
    try {
      const supabase = createClient();
      const { data: authData } = await supabase.auth.getUser();
      const { error } = await (supabase as any).from("cierres_caja").insert({
        fecha_cierre: hoyIso,
        tasa_bcv: tasaBcv || 0,
        esperado_pago_movil_usd: Number(espPagoMovil.toFixed(2)),
        contado_pago_movil_usd: parseFloat(contadoPagoMovil.replace(",", ".")) || 0,
        esperado_efectivo_usd: Number(espEfectivoUsd.toFixed(2)),
        contado_efectivo_usd: parseFloat(contadoEfectivoUsd.replace(",", ".")) || 0,
        esperado_efectivo_ves: Number((espEfectivoVesUsd * (tasaBcv || 0)).toFixed(2)),
        contado_efectivo_ves: parseFloat(contadoEfectivoVes.replace(",", ".")) || 0,
        esperado_zelle_usd: Number(espZelle.toFixed(2)),
        contado_zelle_usd: parseFloat(contadoZelle.replace(",", ".")) || 0,
        esperado_punto_usd: Number(espPunto.toFixed(2)),
        contado_punto_usd: parseFloat(contadoPunto.replace(",", ".")) || 0,
        total_esperado_usd: Number(totalEsperadoUsd.toFixed(2)),
        total_contado_usd: Number(totalContadoUsd.toFixed(2)),
        diferencia_usd: diferenciaUsd,
        observaciones: obsCierre.trim() || null,
        admin_id: authData?.user?.id || null,
        admin_email: authData?.user?.email || null,
      });
      if (error) throw error;
      showToast("Cierre de caja diario guardado y auditado", "success");
      setCierreAbierto(false);
      setObsCierre("");
    } catch (err: any) {
      showToast(err?.message || "Error guardando cierre de caja", "error");
    } finally {
      setGuardandoCierre(false);
    }
  }

  const sugerencias = busquedaPos.trim()
    ? productos
        .filter(
          (p) =>
            (p.nombre || "").toLowerCase().includes(busquedaPos.toLowerCase()) ||
            String((p as any).sku || "").toLowerCase().includes(busquedaPos.toLowerCase())
        )
        .slice(0, 5)
    : [];

  return (
    <div className="space-y-4">
      <div className="p-5 rounded-3xl bg-slate-900/90 border border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display font-bold text-white text-sm flex items-center gap-2">
            <ShoppingCart className="w-4 h-4 text-[#84CC16]" />
            Venta Rápida POS (Detal / Mayor automático)
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="px-3 py-1.5 rounded-xl bg-[#064E3B] text-[#84CC16] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <ScanBarcode className="w-4 h-4" />
              Escanear SKU
            </button>
            <button
              type="button"
              onClick={() => setCierreAbierto((v) => !v)}
              className="px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Lock className="w-3.5 h-3.5" />
              Cierre de Caja
            </button>
          </div>
        </div>

        {/* Buscador rápido de producto para POS */}
        <div className="relative">
          <input
            type="text"
            value={busquedaPos}
            onChange={(e) => setBusquedaPos(e.target.value)}
            placeholder="Escribe nombre o SKU para agregar al ticket POS..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs outline-none focus:border-[#84CC16]"
          />
          {sugerencias.length > 0 && (
            <div className="mt-1 rounded-xl bg-slate-950 border border-slate-700 divide-y divide-slate-800 max-h-44 overflow-y-auto">
              {sugerencias.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    agregarAlPos(p);
                    setBusquedaPos("");
                  }}
                  className="w-full px-3 py-2 text-left text-xs flex items-center justify-between hover:bg-slate-800"
                >
                  <span className="text-white font-semibold truncate">
                    {p.nombre} {(p as any).sku ? `(${(p as any).sku})` : ""}
                  </span>
                  <span className="font-mono text-[#84CC16] shrink-0">
                    {formatoUSD(Number(p.precio_usd ?? 0))} · Stock: {p.stock}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Líneas del ticket */}
        {carrito.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-slate-800">
            {carrito.map((line) => {
              const { precio, esMayor } = calcularPrecioUnitario(line.producto, line.cantidad);
              return (
                <div
                  key={line.producto.id}
                  className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-bold text-white block truncate">
                      {line.producto.nombre}
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {formatoUSD(precio)} c/u{" "}
                      {esMayor && <strong className="text-cyan-400">(Mayor aplicado)</strong>}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setCarrito((prev) =>
                          prev
                            .map((i) =>
                              i.producto.id === line.producto.id
                                ? { ...i, cantidad: i.cantidad - 1 }
                                : i
                            )
                            .filter((i) => i.cantidad > 0)
                        )
                      }
                      className="p-1 rounded bg-slate-800 text-slate-300"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="w-6 text-center font-mono font-bold text-white">
                      {line.cantidad}
                    </span>
                    <button
                      type="button"
                      onClick={() => agregarAlPos(line.producto)}
                      className="p-1 rounded bg-slate-800 text-slate-300"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setCarrito((prev) => prev.filter((i) => i.producto.id !== line.producto.id))
                      }
                      className="p-1 text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
              <input
                type="text"
                value={clientePos}
                onChange={(e) => setClientePos(e.target.value)}
                placeholder="Cliente (opcional)"
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs"
              />
              <select
                value={metodoPos}
                onChange={(e) => setMetodoPos(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs"
              >
                <option value="efectivo_usd">Efectivo USD</option>
                <option value="pago_movil">Pago Móvil</option>
                <option value="efectivo_ves">Efectivo Bs.</option>
                <option value="zelle">Zelle</option>
                <option value="punto">Punto de Venta</option>
              </select>
            </div>

            <div className="flex items-center justify-between pt-2">
              <div>
                <span className="text-sm font-black text-white block">
                  Total: {formatoUSD(totalPosUsd)}
                </span>
                <span className="text-[11px] font-mono text-[#84CC16]">
                  {formatoMonedaSecundaria(totalPosUsd, monedaSecundaria, tasasMonedas, tasaBcv)}
                </span>
              </div>
              <button
                type="button"
                disabled={procesandoVenta}
                onClick={finalizarVentaPos}
                className="px-4 py-2.5 rounded-xl bg-[#84CC16] hover:bg-[#65A30D] text-[#14532D] font-black text-xs inline-flex items-center gap-1.5"
              >
                <Printer className="w-4 h-4" />
                {procesandoVenta ? "Procesando..." : "Cobrar e Imprimir Ticket"}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Arqueo / Cierre de Caja Diario */}
      {cierreAbierto && (
        <form
          onSubmit={guardarCierreCaja}
          className="p-5 rounded-3xl bg-slate-900 border border-amber-500/30 space-y-4"
        >
          <h4 className="font-bold text-amber-300 text-sm">
            Cierre de Caja Diario ({hoyIso})
          </h4>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
            {[
              { label: "Pago Móvil ($)", esp: espPagoMovil, val: contadoPagoMovil, set: setContadoPagoMovil },
              { label: "Efectivo USD ($)", esp: espEfectivoUsd, val: contadoEfectivoUsd, set: setContadoEfectivoUsd },
              { label: "Efectivo Bs.", esp: espEfectivoVesUsd * (tasaBcv || 0), val: contadoEfectivoVes, set: setContadoEfectivoVes },
              { label: "Zelle ($)", esp: espZelle, val: contadoZelle, set: setContadoZelle },
              { label: "Punto ($)", esp: espPunto, val: contadoPunto, set: setContadoPunto },
            ].map((m) => (
              <div key={m.label} className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                <span className="text-[10px] text-slate-400 block">{m.label}</span>
                <span className="text-[10px] font-mono text-emerald-400 block">
                  Esp: {m.esp.toFixed(2)}
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={m.val}
                  onChange={(e) => m.set(e.target.value)}
                  className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white font-mono text-xs"
                />
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs">
            <span>Esperado: <strong>{formatoUSD(totalEsperadoUsd)}</strong></span>
            <span>Contado: <strong>{formatoUSD(totalContadoUsd)}</strong></span>
            <span className={diferenciaUsd === 0 ? "text-emerald-400 font-bold" : "text-amber-400 font-bold"}>
              Diferencia: {diferenciaUsd >= 0 ? "+" : ""}{formatoUSD(diferenciaUsd)}
            </span>
          </div>

          <input
            type="text"
            value={obsCierre}
            onChange={(e) => setObsCierre(e.target.value)}
            placeholder="Observaciones del cierre (opcional)"
            className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs"
          />

          <button
            type="submit"
            disabled={guardandoCierre}
            className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs inline-flex items-center justify-center gap-1.5"
          >
            <CheckCircle2 className="w-4 h-4" />
            {guardandoCierre ? "Guardando cierre..." : "Guardar Cierre de Caja Auditado"}
          </button>
        </form>
      )}

      <BarcodeScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={handleCodigoDetectado}
        title="Escanear SKU para Venta POS"
      />

      <ThermalTicketModal
        isOpen={Boolean(ticketData)}
        onClose={() => setTicketData(null)}
        data={ticketData}
      />
    </div>
  );
}
