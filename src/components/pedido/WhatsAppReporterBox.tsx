"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  MessageCircle,
  Send,
  CheckCircle,
  ExternalLink,
  ShieldCheck,
  Loader2,
} from "lucide-react";
import { OrdenRow } from "@/types/database.types";
import { createClient } from "@/lib/supabase/client";
import { obtenerConfiguracionTienda } from "@/actions/config";
import { formatoUSD, formatoVES } from "@/utils/currency";

interface WhatsAppReporterBoxProps {
  orden: OrdenRow;
  montoAbonoUsd: string | number;
  montoAbonoVes: string | number;
  tasaBcv: string | number;
}

interface VendorChannel {
  id: string;
  nombre: string;
  telefono: string;
  badge: string;
  color: string;
}

const BADGE_STYLES = [
  "border-emerald-500/40 text-emerald-400 bg-emerald-500/10",
  "border-cyan-500/40 text-cyan-400 bg-cyan-500/10",
  "border-amber-500/40 text-amber-400 bg-amber-500/10",
];

export function WhatsAppReporterBox({
  orden,
  montoAbonoUsd,
  montoAbonoVes,
  tasaBcv,
}: WhatsAppReporterBoxProps) {
  const [vendors, setVendors] = useState<VendorChannel[]>([]);
  const [selectedVendorId, setSelectedVendorId] = useState<string>("");
  const [loadingConfig, setLoadingConfig] = useState(true);

  const supabase = createClient();

  const cargarCanalesReales = useCallback(async () => {
    try {
      const [{ data: canalesDb }, config] = await Promise.all([
        (supabase as any)
          .from("canales_contacto")
          .select("id, tipo, etiqueta, valor, activo, orden")
          .eq("tipo", "whatsapp")
          .eq("activo", true)
          .order("orden", { ascending: true }),
        obtenerConfiguracionTienda(),
      ]);

      const lista: VendorChannel[] = [];

      if (Array.isArray(canalesDb) && canalesDb.length > 0) {
        canalesDb.forEach((c: any, idx: number) => {
          const tel = String(c.valor || "").trim();
          if (!tel) return;
          lista.push({
            id: String(c.id),
            nombre: c.etiqueta?.trim() || `Asesor ${idx + 1}`,
            telefono: tel,
            badge: c.etiqueta?.trim() || "WhatsApp",
            color: BADGE_STYLES[idx % BADGE_STYLES.length],
          });
        });
      } else if (config) {
        const candidatos = [
          {
            id: "cfg-1",
            nombre: config.whatsapp_1_nombre?.trim() || "Ventas Principal",
            telefono: (config.whatsapp_1 || config.whatsapp_principal || "").trim(),
            badge: "Principal",
            color: BADGE_STYLES[0],
          },
          {
            id: "cfg-2",
            nombre: config.whatsapp_2_nombre?.trim() || "Soporte",
            telefono: (config.whatsapp_2 || "").trim(),
            badge: "Soporte",
            color: BADGE_STYLES[1],
          },
          {
            id: "cfg-3",
            nombre: config.whatsapp_3_nombre?.trim() || "Despachos",
            telefono: (config.whatsapp_3 || "").trim(),
            badge: "Envíos",
            color: BADGE_STYLES[2],
          },
        ];
        candidatos.forEach((item) => {
          if (item.telefono) lista.push(item);
        });
      }

      setVendors(lista);
      setSelectedVendorId((prev) =>
        lista.some((v) => v.id === prev) ? prev : lista[0]?.id || ""
      );
    } catch (err) {
      console.error("Error al cargar contactos WhatsApp:", err);
    } finally {
      setLoadingConfig(false);
    }
  }, [supabase]);

  useEffect(() => {
    cargarCanalesReales();
    const channel = supabase
      .channel("canales_contacto_public_rt")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "canales_contacto" },
        () => {
          cargarCanalesReales();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [cargarCanalesReales, supabase]);

  const selectedVendor =
    vendors.find((v) => v.id === selectedVendorId) || vendors[0] || null;

  function handleSendWhatsApp() {
    if (!selectedVendor?.telefono) return;

    const phoneClean = selectedVendor.telefono.replace(/[^0-9]/g, "");
    if (!phoneClean) return;

    const trackingUrl = typeof window !== "undefined" ? window.location.href : "";
    const numeroOrden = orden.numero || orden.id.slice(0, 8).toUpperCase();

    const mensaje = `¡Hola ${selectedVendor.nombre}! 👋
Reporto el pago de mi pedido:

📦 *Pedido:* #${numeroOrden}
👤 *Cliente:* ${orden.cliente_nombre || "Cliente"}
📱 *Teléfono:* ${orden.cliente_telefono || "No especificado"}
🚚 *Entrega:* ${orden.metodo_entrega?.toUpperCase() || orden.direccion_entrega || "A convenir"}
💵 *Monto Abono:* ${formatoUSD(montoAbonoUsd)} / ${formatoVES(montoAbonoVes)}
📊 *Tasa BCV:* Bs. ${parseFloat(String(tasaBcv || 0)).toFixed(2)}

🔗 *Enlace de mi orden:* ${trackingUrl}

Adjunto el comprobante para su verificación.`;

    const encoded = encodeURIComponent(mensaje);
    window.open(`https://wa.me/${phoneClean}?text=${encoded}`, "_blank", "noopener,noreferrer");
  }

  return (
    <div className="bg-gradient-to-br from-slate-900 via-slate-900/90 to-emerald-950/30 border border-emerald-500/30 rounded-2xl p-5 sm:p-6 backdrop-blur shadow-xl space-y-4">
      <div className="flex items-center gap-3 border-b border-slate-800 pb-3">
        <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
          <MessageCircle className="w-5 h-5" />
        </div>
        <div>
          <h3 className="text-sm sm:text-base font-bold text-white">
            Notificar Abono Directo por WhatsApp
          </h3>
          <p className="text-xs text-slate-400">
            Canales oficiales activos configurados por la tienda:
          </p>
        </div>
      </div>

      {loadingConfig ? (
        <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
          <span>Cargando canales oficiales...</span>
        </div>
      ) : vendors.length === 0 ? (
        <div className="p-4 rounded-xl bg-slate-950/60 border border-dashed border-slate-800 text-center text-xs text-slate-400">
          No hay números de WhatsApp configurados por el administrador en este momento. Puedes comunicarte directamente usando el Chat P2P de abajo.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {vendors.map((vendor) => {
              const isSelected = selectedVendor?.id === vendor.id;
              return (
                <button
                  key={vendor.id}
                  type="button"
                  onClick={() => setSelectedVendorId(vendor.id)}
                  className={`p-3.5 rounded-xl border text-left transition-all relative ${
                    isSelected
                      ? "bg-slate-800/90 border-emerald-500 shadow-md shadow-emerald-500/10 ring-1 ring-emerald-500/50"
                      : "bg-slate-950/60 border-slate-800 hover:border-slate-700 hover:bg-slate-900/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 mb-1.5">
                    <span className="text-xs font-bold text-white truncate">
                      {vendor.nombre}
                    </span>
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${vendor.color}`}>
                      {vendor.badge}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400 block truncate">
                    {vendor.telefono}
                  </span>
                  {isSelected && (
                    <div className="mt-2 flex items-center gap-1 text-[11px] text-emerald-400 font-semibold">
                      <CheckCircle className="w-3.5 h-3.5" />
                      <span>Seleccionado</span>
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="text-xs text-slate-400 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Mensaje precargado con tu número de orden y monto exacto.</span>
            </div>

            {selectedVendor && (
              <button
                type="button"
                onClick={handleSendWhatsApp}
                className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-400 hover:to-green-500 text-slate-950 font-bold text-xs sm:text-sm shadow-lg shadow-emerald-500/20 transition-all transform active:scale-95"
              >
                <Send className="w-4 h-4" />
                <span>Enviar a {selectedVendor.nombre}</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-80" />
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
