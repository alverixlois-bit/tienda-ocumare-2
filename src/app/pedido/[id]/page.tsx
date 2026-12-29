"use client";

import React, { useState, useEffect, useRef } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  ShoppingBag,
  RefreshCw,
  Truck,
  User,
  Phone,
  MapPin,
  Calendar,
  ShieldCheck,
  Package,
  KeyRound,
  Copy,
  Check,
  Printer,
  Clock,
  Search,
  MessageSquare,
  ExternalLink,
  Loader2,
  WifiOff,
} from "lucide-react";
import { OrdenRow, OrdenItemRow } from "@/types/database.types";
import { createClient } from "@/lib/supabase/client";
import { OrderStatusTracker } from "@/components/pedido/OrderStatusTracker";
import { PaymentDetailsBox } from "@/components/pedido/PaymentDetailsBox";
import { WhatsAppReporterBox } from "@/components/pedido/WhatsAppReporterBox";
import { OrderP2PChat } from "@/components/pedido/OrderP2PChat";
import { DigitalReceiptModal } from "@/components/shared/DigitalReceiptModal";
import {
  obtenerOrdenPorCodigo,
  buscarOrdenesPublicas,
  subirComprobantePago,
  OrdenBusquedaPublica,
} from "@/services/orders.service";
import { adjuntarComprobanteClienteAction } from "@/actions/orders";
import { formatoUSD, formatoVES } from "@/utils/currency";
import { obtenerConfiguracionTienda, ConfiguracionTiendaData } from "@/actions/config";
import {
  guardarPedidoLocal,
  obtenerPedidosLocales,
  PedidoLocalItem,
} from "@/lib/order-history";
import {
  obtenerComprobantesPendientesPorOrden,
  eliminarComprobantePendiente,
  actualizarIntentoComprobante,
  ComprobantePendiente,
} from "@/lib/receipt-queue";

function isUUID(str: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
}

export default function PedidoPage() {
  const params = useParams();
  const orderId = params?.id as string;

  const [orden, setOrden] = useState<OrdenRow | null>(null);
  const [items, setItems] = useState<OrdenItemRow[]>([]);
  const [configTienda, setConfigTienda] = useState<ConfiguracionTiendaData | null>(null);
  const [loading, setLoading] = useState(true);
  const [mostrarComprobante, setMostrarComprobante] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [lastChatActivity, setLastChatActivity] = useState<string | null>(null);
  const [pedidosLocales, setPedidosLocales] = useState<PedidoLocalItem[]>([]);
  const [consultaBuscar, setConsultaBuscar] = useState("");
  const [buscandoOrden, setBuscandoOrden] = useState(false);
  const [resultadosBusqueda, setResultadosBusqueda] = useState<OrdenBusquedaPublica[] | null>(null);
  const [pendientesCola, setPendientesCola] = useState<ComprobantePendiente[]>([]);
  const [reintentandoCola, setReintentandoCola] = useState(false);
  const qrPrintRef = useRef<HTMLCanvasElement>(null);

  const supabase = createClient();

  function copyQuick(text: string, key: string) {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  }

  useEffect(() => {
    setPedidosLocales(obtenerPedidosLocales());
  }, []);

  // Generar QR para impresión cuando la orden esté disponible
  useEffect(() => {
    if (!orden?.numero || !qrPrintRef.current) return;
    const qrUrl = `${window.location.origin}/pedido/${orden.numero}`;
    import("qrcode").then((QRCode) => {
      QRCode.toCanvas(qrPrintRef.current!, qrUrl, {
        width: 128,
        margin: 1,
        color: { dark: "#0F172A", light: "#FFFFFF" },
        errorCorrectionLevel: "M",
      }).catch(console.warn);
    });
  }, [orden?.numero]);

  useEffect(() => {
    if (!orderId) return;
    cargarOrden();

    // Suscripción Realtime para actualizar la orden si el vendedor cambia su estado
    const channel = supabase
      .channel(`orden_watch_${orderId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "ordenes",
        },
        (payload) => {
          const nueva = payload.new as OrdenRow;
          if (nueva && (nueva.id === orderId || nueva.numero === orderId)) {
            setOrden(nueva);
          } else {
            cargarOrden();
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "pedidos",
        },
        () => {
          cargarOrden();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [orderId]);

  async function cargarOrden() {
    setLoading(true);
    try {
      const cleanId = decodeURIComponent(orderId || "").trim();
      const { data: encontrada } = await obtenerOrdenPorCodigo(supabase, cleanId);

      // Si se encontró la orden, asignar y cargar items
      if (encontrada) {
        setOrden(encontrada);
        guardarPedidoLocal({
          id: encontrada.id,
          codigo_orden: encontrada.numero,
          fecha: encontrada.created_at,
          total_usd: Number(encontrada.total_usd || 0),
          estatus: encontrada.estado,
          updated_at: encontrada.updated_at,
        });
        const pendientes = await obtenerComprobantesPendientesPorOrden(encontrada.id);
        setPendientesCola(pendientes);

        // Cargar ítems vinculados
        const idsBuscados = Array.from(new Set([encontrada.id, cleanId, encontrada.numero].filter(Boolean)));
        const { data: itemsData } = await supabase
          .from("orden_items")
          .select("*")
          .in("orden_id", idsBuscados);

        if (itemsData && itemsData.length > 0) {
          setItems(itemsData);
        }
      }

      // 3. Cargar configuración y datos bancarios de la tienda
      try {
        const conf = await obtenerConfiguracionTienda();
        if (conf) {
          setConfigTienda(conf);
        }
      } catch (errConfig) {
        console.warn("Aviso cargando configuración de tienda:", errConfig);
      }
    } catch (err) {
      console.error("Error al cargar orden:", err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!orden?.id) return;
    const syncCola = async () => {
      const list = await obtenerComprobantesPendientesPorOrden(orden.id);
      setPendientesCola(list);
    };
    window.addEventListener("ocumare:receipt-queue-updated", syncCola);
    return () => window.removeEventListener("ocumare:receipt-queue-updated", syncCola);
  }, [orden?.id]);

  async function reintentarSubidaDesdePagina(item: ComprobantePendiente) {
    if (!orden?.id) return;
    setReintentandoCola(true);
    try {
      const fileObj = new File([item.blob], item.fileName, {
        type: item.mimeType || item.blob.type || "image/jpeg",
      });
      const { path, error } = await subirComprobantePago(supabase, fileObj);
      if (error || !path) {
        await actualizarIntentoComprobante(item.id, item.intentos + 1, error || "Error de red");
      } else {
        const res = await adjuntarComprobanteClienteAction(orden.id, path);
        if (res.success) {
          await eliminarComprobantePendiente(item.id);
          await cargarOrden();
        } else {
          await actualizarIntentoComprobante(item.id, item.intentos + 1, res.error || "No se pudo vincular");
        }
      }
    } finally {
      const list = await obtenerComprobantesPendientesPorOrden(orden.id);
      setPendientesCola(list);
      setReintentandoCola(false);
    }
  }

  async function handleBuscarOrdenPerdida(e: React.FormEvent) {
    e.preventDefault();
    const q = consultaBuscar.trim();
    if (q.length < 3) return;
    setBuscandoOrden(true);
    try {
      const { data } = await buscarOrdenesPublicas(supabase, q);
      setResultadosBusqueda(data);
    } finally {
      setBuscandoOrden(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-slate-400 p-6">
        <RefreshCw className="w-10 h-10 animate-spin text-cyan-400 mb-4" />
        <p className="text-base font-medium text-white">Cargando detalles de tu encargo...</p>
        <p className="text-xs text-slate-500 mt-1">Conectando con Supabase Realtime</p>
      </div>
    );
  }

  if (!orden) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-slate-300 p-4 sm:p-6">
        <div className="w-full max-w-lg bg-slate-900/90 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6">
          <div className="text-center space-y-2">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-800 border border-slate-700 flex items-center justify-center text-cyan-400">
              <ShoppingBag className="w-7 h-7" />
            </div>
            <h2 className="text-xl font-bold text-white">Pedido no encontrado</h2>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              No pudimos localizar la orden solicitada. Puedes buscarla por tu código de orden o número de teléfono, o abrir una de tus órdenes recientes.
            </p>
          </div>

          {/* Buscador por código de orden o teléfono */}
          <form onSubmit={handleBuscarOrdenPerdida} className="space-y-2">
            <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block">
              Buscar por Código de Orden o Teléfono
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={consultaBuscar}
                  onChange={(e) => setConsultaBuscar(e.target.value)}
                  placeholder="Ej: ORD-475944 o 04121234567"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:border-cyan-500 outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={buscandoOrden || consultaBuscar.trim().length < 3}
                className="px-4 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs flex items-center gap-1.5 disabled:opacity-50"
              >
                {buscandoOrden ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                <span>Buscar</span>
              </button>
            </div>
          </form>

          {/* Resultados de búsqueda */}
          {resultadosBusqueda !== null && (
            <div className="space-y-2">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                Resultados ({resultadosBusqueda.length})
              </span>
              {resultadosBusqueda.length === 0 ? (
                <p className="text-xs text-slate-400 bg-slate-950/60 border border-slate-800 rounded-xl p-3 text-center">
                  No encontramos coincidencias. Verifica el código o teléfono.
                </p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {resultadosBusqueda.map((res) => (
                    <Link
                      key={res.id}
                      href={`/pedido/${res.codigo_orden}`}
                      className="flex items-center justify-between p-3 rounded-xl bg-emerald-950/30 border border-emerald-500/30 hover:border-emerald-400 text-xs transition-colors"
                    >
                      <div>
                        <span className="font-mono font-bold text-emerald-300 block">
                          #{res.codigo_orden}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {res.cliente_nombre || "Cliente"} • {formatoUSD(res.total_usd)}
                        </span>
                      </div>
                      <ExternalLink className="w-4 h-4 text-emerald-400 shrink-0" />
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Órdenes recientes en localStorage ("Mis Pedidos") */}
          {pedidosLocales.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-800">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                Mis Pedidos Recientes en este Dispositivo
              </span>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {pedidosLocales.slice(0, 5).map((ped) => (
                  <div
                    key={ped.codigo_orden}
                    className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-white block truncate">
                        #{ped.codigo_orden}
                      </span>
                      <span className="text-[11px] text-slate-400 block">
                        {new Date(ped.fecha).toLocaleDateString("es-VE")} • {formatoUSD(ped.total_usd)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Link
                        href={`/pedido/${ped.codigo_orden}`}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold text-[11px]"
                      >
                        Abrir
                      </Link>
                      <Link
                        href={`/pedido/${ped.codigo_orden}#chat-p2p`}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 font-bold text-[11px] flex items-center gap-1"
                      >
                        <MessageSquare className="w-3 h-3" />
                        <span>Chat</span>
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="pt-2 flex justify-center">
            <Link
              href="/"
              className="w-full text-center px-5 py-2.5 rounded-xl bg-[#064E3B] hover:bg-[#0D6E53] text-[#84CC16] font-bold text-xs transition-colors"
            >
              Volver al Catálogo
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const esAbono = orden.modalidad_pago === "abono";
  const abonoPendiente = orden.estado === "pendiente" || orden.estado === "pendiente_abono";
  const ultimaActualizacionIso =
    lastChatActivity && new Date(lastChatActivity) > new Date(orden.updated_at || orden.created_at)
      ? lastChatActivity
      : orden.updated_at || orden.created_at;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between">
      {/* Header compacto sin recorte horizontal en móvil */}
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur-md sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2.5 sm:py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          {/* Fila 1: Volver + Orden + Badge estado */}
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <Link
                href="/catalogo"
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
                title="Volver al catálogo"
              >
                <ArrowLeft className="w-5 h-5" />
              </Link>

              <div className="h-6 w-[1px] bg-slate-800 shrink-0" />

              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-extrabold text-white text-sm sm:text-base font-mono truncate">
                    Orden #{orden.numero}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyQuick(orden.numero, "header_codigo")}
                    className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors shrink-0"
                    title="Copiar código de orden"
                  >
                    {copiedKey === "header_codigo" ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
                  <span className="flex items-center gap-1 truncate">
                    <Calendar className="w-3 h-3 shrink-0" />
                    <span>{new Date(orden.created_at).toLocaleString("es-VE")}</span>
                  </span>
                  <span className="hidden sm:inline text-slate-600">•</span>
                  <span className="inline-flex items-center gap-1 text-cyan-300 font-mono">
                    <Clock className="w-3 h-3 shrink-0" />
                    <span>
                      Última act.: {new Date(ultimaActualizacionIso).toLocaleTimeString("es-VE", { hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </span>
                </div>
              </div>
            </div>

            <span className="sm:hidden shrink-0 whitespace-nowrap px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 uppercase tracking-wide">
              {orden.estado}
            </span>
          </div>

          {/* Fila 2 en móvil / derecha en desktop: Acciones + Badge desktop */}
          <div className="flex items-center gap-2 sm:justify-end">
            <button
              type="button"
              onClick={() => setMostrarComprobante(true)}
              className="flex-1 sm:flex-initial justify-center px-3 py-1.5 rounded-xl text-xs font-bold bg-[#064E3B] text-[#84CC16] border border-[#0D6E53] hover:bg-[#0D6E53] transition-all flex items-center gap-1.5 whitespace-nowrap"
            >
              <span>🧾 Comprobante &amp; QR</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-800 text-white border border-slate-700 hover:bg-slate-700 transition-all flex items-center gap-1.5 print:hidden shrink-0"
              title="Imprimir PDF"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Imprimir PDF</span>
            </button>
            <span className="hidden sm:inline-flex shrink-0 whitespace-nowrap px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 uppercase tracking-wide">
              {orden.estado}
            </span>
          </div>
        </div>
      </header>

      {/* Contenido Principal */}
      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 flex-1 space-y-6">
        {/* Banner PIN de Seguridad y Despacho Stitch */}
        <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-r from-[#064E3B] via-[#043E2F] to-[#0D6E53] text-white border border-[#84CC16]/30 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#84CC16] text-[#14532D] flex items-center justify-center font-black shadow-md shrink-0">
              <KeyRound className="w-6 h-6" />
            </div>
            <div>
              <span className="text-[10px] font-bold text-emerald-200 uppercase tracking-wider block">
                PIN Secreto para Entrega Personal / Retiro Seguro
              </span>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="font-display font-black text-2xl sm:text-3xl tracking-widest text-[#84CC16]">
                  {orden.pin_entrega || "8492"}
                </span>
                <span className="text-[11px] text-white/80">
                  (Entrega protegida contra fraude)
                </span>
              </div>
              <p className="text-[11px] text-emerald-100/90 mt-0.5">
                Presenta este código de 4 dígitos al despachador en el punto seguro de entrega para validar tu orden.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (orden.pin_entrega) {
                copyQuick(orden.pin_entrega, "pin_entrega");
              }
            }}
            className="px-4 py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-bold text-white transition-all flex items-center justify-center gap-1.5 self-start sm:self-center shrink-0"
          >
            {copiedKey === "pin_entrega" ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#84CC16]" />
                <span>PIN Copiado</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copiar PIN</span>
              </>
            )}
          </button>
        </div>

        {/* Banner de Comprobante en Cola IndexedDB (Señal inestable) */}
        {pendientesCola.length > 0 && (
          <div className="p-4 rounded-2xl bg-amber-950/40 border border-amber-500/40 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5 text-amber-200 min-w-0">
              <WifiOff className="w-5 h-5 text-amber-400 shrink-0" />
              <div>
                <p className="font-bold text-white">
                  Tienes un capture pendiente de reintento ({pendientesCola[0].fileName})
                </p>
                <p className="text-[11px] text-amber-300/80 font-mono">
                  Guardado en este dispositivo · Intentos: {pendientesCola[0].intentos} · Se subirá automáticamente al recuperar conexión
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={reintentandoCola}
              onClick={() => reintentarSubidaDesdePagina(pendientesCola[0])}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shrink-0 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${reintentandoCola ? "animate-spin" : ""}`} />
              <span>{reintentandoCola ? "Reintentando..." : "Reintentar subida"}</span>
            </button>
          </div>
        )}

        {/* Línea de tiempo visual del pedido */}
        <OrderStatusTracker estado={orden.estado} />

        {/* Datos Bancarios de Pago si está en estado pendiente de abono */}
        {abonoPendiente && (
          <PaymentDetailsBox
            montoAbonoUsd={esAbono ? orden.monto_inicial_usd : orden.total_usd}
            montoAbonoVes={esAbono ? orden.monto_inicial_ves : orden.total_ves}
            tasaBcv={orden.tasa_cambio_bcv}
            codigoOrden={orden.numero}
            referenciaPago={orden.referencia_pago}
            configTienda={configTienda}
          />
        )}

        {/* Notificación y Reporte de Pago vía WhatsApp a 3 Vendedores */}
        <WhatsAppReporterBox
          orden={orden}
          montoAbonoUsd={esAbono ? orden.monto_inicial_usd : orden.total_usd}
          montoAbonoVes={esAbono ? orden.monto_inicial_ves : orden.total_ves}
          tasaBcv={orden.tasa_cambio_bcv}
        />

        {/* Layout en dos columnas: Izquierda detalles / Derecha Chat P2P */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Columna Izquierda: Resumen de la Orden y Productos */}
          <div className="lg:col-span-5 space-y-5">
            {/* Tarjeta de Datos de Envío */}
            <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3 backdrop-blur">
              <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <Truck className="w-4 h-4 text-cyan-400" />
                Datos de Envío y Receptor
              </h3>

              <div className="space-y-2 text-xs">
                <div className="flex items-center gap-2 text-slate-300">
                  <User className="w-3.5 h-3.5 text-slate-500" />
                  <span className="font-semibold text-white">{orden.cliente_nombre}</span>
                </div>

                {orden.cliente_telefono && (
                  <div className="flex items-center gap-2 text-slate-300">
                    <Phone className="w-3.5 h-3.5 text-slate-500" />
                    <span>{orden.cliente_telefono}</span>
                  </div>
                )}

                <div className="flex items-start gap-2 text-slate-300">
                  <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                  <div>
                    <span className="block">{orden.direccion_entrega || "Ocumare"}</span>
                    <span className="text-[11px] text-cyan-400 font-bold uppercase mt-0.5 block">
                      Agencia: {orden.metodo_entrega}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Tarjeta de Desglose Financiero */}
            <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3 backdrop-blur text-xs">
              <h3 className="font-semibold text-slate-400 uppercase tracking-wider">
                Desglose Financiero (Multidivisa)
              </h3>

              <div className="space-y-2 divide-y divide-slate-800/80">
                <div className="flex justify-between py-1 text-slate-400">
                  <span>Total de la Orden:</span>
                  <div className="text-right">
                    <span className="font-mono text-white font-bold block">
                      {formatoUSD(orden.total_usd)}
                    </span>
                    <span className="text-[10px] text-slate-500 font-mono block">
                      {formatoVES(orden.total_ves)}
                    </span>
                  </div>
                </div>

                <div className="flex justify-between py-1.5 text-emerald-400">
                  <span className="font-semibold">Abono Inicial 50%:</span>
                  <div className="text-right">
                    <span className="font-mono font-extrabold text-sm block">
                      {formatoUSD(orden.monto_inicial_usd)}
                    </span>
                    <span className="text-[10px] font-mono block">
                      {formatoVES(orden.monto_inicial_ves)}
                    </span>
                  </div>
                </div>

                <div className="flex justify-between py-1 text-slate-400">
                  <span>Saldo Restante al Entregar:</span>
                  <div className="text-right">
                    <span className="font-mono text-slate-200 font-medium block">
                      {formatoUSD(orden.saldo_pendiente_usd)}
                    </span>
                    <span className="text-[10px] text-slate-500 font-mono block">
                      {formatoVES(orden.saldo_pendiente_ves)}
                    </span>
                  </div>
                </div>

                <div className="flex justify-between pt-2 text-[11px] text-slate-500 font-mono">
                  <span>Tasa BCV fijada en orden:</span>
                  <span>Bs. {parseFloat(orden.tasa_cambio_bcv || "0").toFixed(2)}</span>
                </div>
              </div>
            </div>

            {/* Lista de Ítems del Pedido */}
            {items.length > 0 && (
              <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3 backdrop-blur">
                <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Package className="w-4 h-4 text-cyan-400" />
                  Productos en este Encargo ({items.length})
                </h3>

                <div className="space-y-2.5 max-h-56 overflow-y-auto">
                  {items.map((item) => (
                    <div
                      key={item.id}
                      className="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center justify-between text-xs"
                    >
                      <div>
                        <h4 className="font-semibold text-white truncate max-w-[200px]">
                          {item.producto_titulo}
                        </h4>
                        <span className="text-[11px] text-slate-400 block">
                          Cant: {item.cantidad} {item.unidad_medida} &bull; {formatoUSD(item.precio_unitario_usd)} c/u
                        </span>
                      </div>
                      <span className="font-mono font-bold text-cyan-400">
                        {formatoUSD(item.subtotal_usd)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Columna Derecha: Chat P2P Directo con el Vendedor */}
          <div className="lg:col-span-7">
            <OrderP2PChat
              orden={orden}
              onOrderUpdated={cargarOrden}
              onLastActivity={(iso) => setLastChatActivity(iso)}
            />
          </div>
        </div>
      </main>

      {/* ✅ Bloque de QR imprimible — visible solo en @media print */}
      <div className="hidden print:block mx-auto max-w-xs text-center py-6 space-y-2">
        <p className="font-bold text-slate-900 text-sm">Código QR de Verificación</p>
        <div className="flex justify-center">
          <canvas ref={qrPrintRef} className="rounded-xl border border-slate-200" />
        </div>
        <p className="text-xs text-slate-500 font-mono break-all">
          /pedido/{orden.numero}
        </p>
        <p className="text-[10px] text-slate-400">
          Escanea para verificar autenticidad del encargo en tiempo real.
        </p>
      </div>

      {/* Footer */}
      <footer className="border-t border-slate-900 py-4 text-center text-xs text-slate-500">
        OcumareHub &copy; {new Date().getFullYear()} — Plataforma Segura de Comercio por Encargo.
      </footer>
      {/* Modal Comprobante Digital con QR y Talón */}
      {mostrarComprobante && (
        <DigitalReceiptModal
          orden={{
            numero: orden.numero,
            cliente_nombre: orden.cliente_nombre,
            cliente_telefono: orden.cliente_telefono,
            cliente_cedula: (orden as any).cliente_cedula,
            metodo_entrega: orden.metodo_entrega,
            direccion_entrega: orden.direccion_entrega,
            total_usd: parseFloat(String(orden.total_usd || 0)),
            monto_inicial_usd: parseFloat(String(orden.monto_inicial_usd || 0)),
            saldo_restante_usd: parseFloat(String((orden as any).saldo_restante_usd || (orden as any).saldo_pendiente_usd || (parseFloat(String(orden.total_usd || 0)) - parseFloat(String(orden.monto_inicial_usd || 0))))),
            estado: orden.estado,
            created_at: orden.created_at,
            referencia_pago: orden.referencia_pago,
            guia_seguimiento: (orden as any).guia_seguimiento,
            pin_entrega: orden.pin_entrega,
          }}
          tasaBcv={parseFloat(String(orden.tasa_cambio_bcv || 36.5))}
          onClose={() => setMostrarComprobante(false)}
        />
      )}
    </div>
  );
}
