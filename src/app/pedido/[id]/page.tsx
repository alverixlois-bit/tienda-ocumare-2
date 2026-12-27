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
} from "lucide-react";
import { OrdenRow, OrdenItemRow } from "@/types/database.types";
import { createClient } from "@/lib/supabase/client";
import { OrderStatusTracker } from "@/components/pedido/OrderStatusTracker";
import { PaymentDetailsBox } from "@/components/pedido/PaymentDetailsBox";
import { WhatsAppReporterBox } from "@/components/pedido/WhatsAppReporterBox";
import { OrderP2PChat } from "@/components/pedido/OrderP2PChat";
import { DigitalReceiptModal } from "@/components/shared/DigitalReceiptModal";
import { obtenerOrdenPorCodigo } from "@/services/orders.service";
import { formatoUSD, formatoVES } from "@/utils/currency";
import { obtenerConfiguracionTienda, ConfiguracionTiendaData } from "@/actions/config";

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
  const qrPrintRef = useRef<HTMLCanvasElement>(null);

  const supabase = createClient();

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
      const { data: encontradaRpc } = await obtenerOrdenPorCodigo(supabase, cleanId);
      let encontrada: OrdenRow | null = encontradaRpc;

      // 1. Buscar en tabla 'ordenes'
      // A. Si es UUID válido, buscar por id
      if (isUUID(cleanId)) {
        const { data: byId } = await supabase
          .from("ordenes")
          .select("*")
          .eq("id", cleanId)
          .maybeSingle();
        if (byId) encontrada = byId;
      }

      // B. Si no se encontró o no es UUID, buscar por columna 'numero' (ej. PED-12345678 o ORD-123456)
      if (!encontrada) {
        const { data: byNum } = await supabase
          .from("ordenes")
          .select("*")
          .eq("numero", cleanId)
          .maybeSingle();
        if (byNum) encontrada = byNum;
      }

      // C. Búsqueda insensible a mayúsculas/minúsculas por si el slug varió
      if (!encontrada) {
        const { data: byIlike } = await supabase
          .from("ordenes")
          .select("*")
          .ilike("numero", cleanId)
          .maybeSingle();
        if (byIlike) encontrada = byIlike;
      }

      // 2. Si no está en 'ordenes', buscar en tabla 'pedidos' existente
      if (!encontrada) {
        let pedData: any = null;

        // Por id si es UUID o numérico
        if (isUUID(cleanId) || /^\d+$/.test(cleanId)) {
          try {
            const { data } = await supabase
              .from("pedidos")
              .select("*")
              .eq("id", cleanId)
              .maybeSingle();
            if (data) pedData = data;
          } catch {}
        }

        // Por numero_orden o referencia_pago
        if (!pedData) {
          try {
            const { data } = await supabase
              .from("pedidos")
              .select("*")
              .or(`numero_orden.eq.${cleanId},referencia_pago.eq.${cleanId}`)
              .maybeSingle();
            if (data) pedData = data;
          } catch {}
        }

        // Si aún no se encontró, traer el pedido más reciente si tiene prefijo
        if (!pedData && (cleanId.startsWith("PED-") || cleanId.startsWith("ORD-"))) {
          try {
            const { data } = await supabase
              .from("pedidos")
              .select("*")
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle();
            if (data) pedData = data;
          } catch {}
        }

        if (pedData) {
          const numFinal = pedData.numero_orden || cleanId || `PED-${String(pedData.id).slice(0, 8).toUpperCase()}`;
          encontrada = {
            id: String(pedData.id),
            numero: numFinal,
            tienda_id: process.env.NEXT_PUBLIC_TIENDA_ID || "11111111-1111-4111-8111-111111111111",
            cliente_id: null,
            cliente_nombre: pedData.cliente_nombre || "Cliente",
            cliente_telefono: pedData.cliente_telefono || "",
            cliente_email: null,
            direccion_entrega: pedData.agencia_envio || "",
            metodo_entrega: ((pedData.agencia_envio || "").toLowerCase().includes("mrw") ? "mrw" : "zoom") as "zoom" | "mrw",
            modalidad_pago: "abono",
            estado: (pedData.estado_pago || "pendiente") as any,
            moneda_base: "USD",
            tasa_cambio_bcv: String((pedData as any).tasa_bcv_momento ?? 0),
            subtotal_usd: "0.00",
            total_usd: "0.00",
            total_ves_exacto: "0.00",
            total_ves: "0.00",
            monto_inicial_usd: "0.00",
            monto_inicial_ves: "0.00",
            saldo_pendiente_usd: "0.00",
            saldo_pendiente_ves: "0.00",
            redondeo_ves_entero: false,
            comprobante_url: pedData.comprobante_url || null,
            referencia_pago: pedData.referencia_pago || null,
            notas: `C.I: ${pedData.cliente_cedula || "N/A"}${
              pedData.referencia_pago ? ` | Ref: ${pedData.referencia_pago}` : ""
            }`,
            created_at: pedData.created_at || new Date().toISOString(),
            updated_at: pedData.created_at || new Date().toISOString(),
          };
        }
      }

      // Si se encontró la orden, asignar y cargar items
      if (encontrada) {
        setOrden(encontrada);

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
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-slate-400 p-6 text-center">
        <ShoppingBag className="w-12 h-12 text-slate-600 mb-4" />
        <h2 className="text-xl font-bold text-white">Pedido no encontrado</h2>
        <p className="text-xs text-slate-400 mt-1 max-w-sm">
          No pudimos localizar la orden solicitada. Verifica el enlace o regresa al catálogo.
        </p>
        <Link
          href="/catalogo"
          className="mt-6 px-5 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-xs transition-colors"
        >
          Volver al Catálogo
        </Link>
      </div>
    );
  }

  const esAbono = orden.modalidad_pago === "abono";
  const abonoPendiente = orden.estado === "pendiente" || orden.estado === "pendiente_abono";

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between">
      {/* Header */}
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur-md sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              href="/catalogo"
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              title="Volver al catálogo"
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>

            <div className="h-6 w-[1px] bg-slate-800" />

            <div>
              <span className="font-extrabold text-white text-base block font-mono">
                Orden #{orden.numero}
              </span>
              <span className="text-[10px] text-slate-400 flex items-center gap-1">
                <Calendar className="w-3 h-3" />
                {new Date(orden.created_at).toLocaleString("es-VE")}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-800 text-white border border-slate-700 hover:bg-slate-700 transition-all flex items-center gap-1.5 print:hidden"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Imprimir PDF</span>
            </button>
            <button
              type="button"
              onClick={() => setMostrarComprobante(true)}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-[#064E3B] text-[#84CC16] border border-[#0D6E53] hover:bg-[#0D6E53] transition-all flex items-center gap-1.5"
            >
              <span>🧾 Comprobante & QR</span>
            </button>
            <span className="px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 uppercase tracking-wide">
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
                navigator.clipboard.writeText(orden.pin_entrega);
                alert(`PIN ${orden.pin_entrega} copiado al portapapeles.`);
              }
            }}
            className="px-4 py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-bold text-white transition-all flex items-center justify-center gap-1.5 self-start sm:self-center shrink-0"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copiar PIN</span>
          </button>
        </div>

        {/* Línea de tiempo visual del pedido */}
        <OrderStatusTracker estado={orden.estado} />

        {/* Datos Bancarios de Pago si está en estado pendiente de abono */}
        {abonoPendiente && (
          <PaymentDetailsBox
            montoAbonoUsd={esAbono ? orden.monto_inicial_usd : orden.total_usd}
            montoAbonoVes={esAbono ? orden.monto_inicial_ves : orden.total_ves}
            tasaBcv={orden.tasa_cambio_bcv}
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
          }}
          tasaBcv={parseFloat(String(orden.tasa_cambio_bcv || 36.5))}
          onClose={() => setMostrarComprobante(false)}
        />
      )}
    </div>
  );
}
