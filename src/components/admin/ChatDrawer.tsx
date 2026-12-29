"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  X,
  Send,
  CheckCircle2,
  Truck,
  ExternalLink,
  MessageSquare,
  ShieldCheck,
  Eye,
  KeyRound,
  Loader2,
  FileText,
  AlertCircle,
  MapPin,
} from "lucide-react";
import { OrdenRow, EstadoOrden } from "@/types/database.types";
import { createClient } from "@/lib/supabase/client";
import { formatoUSD, formatoVES } from "@/utils/currency";
import {
  actualizarEstadoOrdenAction,
  asignarGuiaEnvioAction,
  enviarMensajeChatAction,
  obtenerUrlComprobanteAction,
  validarPinEntregaAction,
} from "@/actions/orders";

interface ChatMensajeP2P {
  id: string;
  canal_tipo: string;
  orden_id: string | null;
  emisor_tipo: "cliente" | "admin";
  contenido: string | null;
  adjunto_url: string | null;
  adjunto_tipo: string | null;
  atendido_por_alias: string | null;
  created_at: string;
}

interface ChatDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  orden: OrdenRow | null;
  onOrderUpdated: () => void;
  showToast: (msg: string, type: "success" | "error" | "info") => void;
}

export function ChatDrawer({
  isOpen,
  onClose,
  orden,
  onOrderUpdated,
  showToast,
}: ChatDrawerProps) {
  const [mensajes, setMensajes] = useState<ChatMensajeP2P[]>([]);
  const [nuevoMensaje, setNuevoMensaje] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [actualizandoEstado, setActualizandoEstado] = useState(false);
  const [zoomComprobante, setZoomComprobante] = useState(false);

  // Signed URL para comprobante privado
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [isPdf, setIsPdf] = useState(false);
  const [loadingComprobante, setLoadingComprobante] = useState(false);
  const [errorComprobante, setErrorComprobante] = useState<string | null>(null);

  // Sub-panel inline para Guía Courier o PIN Personal (sin prompt() nativo)
  const [modoDespacho, setModoDespacho] = useState<"none" | "guia" | "pin">("none");
  const [empresaGuia, setEmpresaGuia] = useState("Zoom");
  const [numeroGuia, setNumeroGuia] = useState("");
  const [pinInput, setPinInput] = useState("");

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const supabase = createClient();

  const esEntregaPersonal = Boolean(
    orden &&
      (orden.metodo_entrega === "personal" ||
        orden.tipo_entrega === "entrega_personal" ||
        orden.tipo_entrega === "personal" ||
        (orden.direccion_entrega || "").toLowerCase().includes("entrega personal"))
  );

  const cargarMensajes = useCallback(
    async (ordenId: string) => {
      try {
        const sb = supabase as any;
        const { data, error } = await sb
          .from("chat_mensajes")
          .select("*")
          .eq("canal_tipo", "cliente_p2p")
          .eq("orden_id", ordenId)
          .order("created_at", { ascending: true });

        if (error) {
          console.warn("Aviso al cargar chat:", error.message);
          return;
        }
        if (Array.isArray(data)) {
          setMensajes(data as ChatMensajeP2P[]);
        }
      } catch (err) {
        console.error("Error al cargar mensajes:", err);
      }
    },
    [supabase]
  );

  useEffect(() => {
    if (!isOpen || !orden?.id) return;

    setModoDespacho("none");
    setPinInput("");
    setNumeroGuia(orden.guia_seguimiento || "");
    setEmpresaGuia(
      orden.metodo_entrega === "mrw"
        ? "MRW"
        : orden.metodo_entrega === "tealca"
        ? "Tealca"
        : "Zoom"
    );

    cargarMensajes(orden.id);

    const channel = supabase
      .channel(`chat_admin_orden_${orden.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "chat_mensajes",
          filter: `orden_id=eq.${orden.id}`,
        },
        (payload) => {
          const newMsg = payload.new as ChatMensajeP2P;
          if (newMsg.canal_tipo !== "cliente_p2p") return;
          setMensajes((prev) => {
            if (prev.some((m) => m.id === newMsg.id)) return prev;
            return [...prev, newMsg];
          });
          setTimeout(() => scrollToBottom(), 50);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [isOpen, orden?.id, cargarMensajes, supabase]);

  useEffect(() => {
    if (!isOpen || !orden?.comprobante_url) {
      setSignedUrl(null);
      setErrorComprobante(null);
      setIsPdf(false);
      return;
    }

    let cancelled = false;
    setLoadingComprobante(true);
    setErrorComprobante(null);

    obtenerUrlComprobanteAction(orden.comprobante_url).then((res) => {
      if (cancelled) return;
      setLoadingComprobante(false);
      if (res.url) {
        setSignedUrl(res.url);
        setIsPdf(Boolean(res.isPdf));
      } else {
        setSignedUrl(null);
        setErrorComprobante(res.error || "No se pudo cargar el comprobante.");
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isOpen, orden?.id, orden?.comprobante_url]);

  useEffect(() => {
    scrollToBottom();
  }, [mensajes]);

  function scrollToBottom() {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }

  async function enviarMensaje(e: React.FormEvent) {
    e.preventDefault();
    const texto = nuevoMensaje.trim();
    if (!texto || !orden?.id || enviando) return;

    setEnviando(true);
    setNuevoMensaje("");

    try {
      const res = await enviarMensajeChatAction({
        ordenId: orden.id,
        remitente: "admin",
        mensaje: texto,
        adminAlias: "Asesor",
      });

      if (!res.success) {
        showToast(res.error || "No se pudo enviar el mensaje", "error");
        setNuevoMensaje(texto);
        return;
      }

      if (res.data) {
        const msg = res.data as ChatMensajeP2P;
        setMensajes((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      }
    } catch {
      showToast("No se pudo enviar el mensaje", "error");
      setNuevoMensaje(texto);
    } finally {
      setEnviando(false);
    }
  }

  async function actualizarEstadoOrden(nuevoEstado: EstadoOrden, mensajeNotificacion: string) {
    if (!orden?.id) return;
    setActualizandoEstado(true);

    try {
      const res = await actualizarEstadoOrdenAction(orden.id, nuevoEstado, "@admin");
      if (!res.success) {
        showToast(res.error || "No se pudo actualizar el estado", "error");
        return;
      }

      await enviarMensajeChatAction({
        ordenId: orden.id,
        remitente: "admin",
        mensaje: mensajeNotificacion,
        adminAlias: "Sistema",
      });

      showToast(`Orden actualizada a: "${nuevoEstado}"`, "success");
      onOrderUpdated();
      await cargarMensajes(orden.id);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error al actualizar estado";
      showToast(msg, "error");
    } finally {
      setActualizandoEstado(false);
    }
  }

  async function handleConfirmarGuia(e: React.FormEvent) {
    e.preventDefault();
    if (!orden?.id || !numeroGuia.trim()) return;
    setActualizandoEstado(true);
    try {
      const res = await asignarGuiaEnvioAction(orden.id, empresaGuia, numeroGuia.trim(), "@admin");
      if (!res.success) {
        showToast(res.error || "Error al asignar guía", "error");
        return;
      }
      await enviarMensajeChatAction({
        ordenId: orden.id,
        remitente: "admin",
        mensaje: `📦 ¡Tu pedido ha sido DESPACHADO! Empresa: ${empresaGuia}. Número de Guía: ${numeroGuia.trim()}.`,
        adminAlias: "Sistema",
      });
      showToast(`Guía ${numeroGuia.trim()} asignada`, "success");
      setModoDespacho("none");
      onOrderUpdated();
      await cargarMensajes(orden.id);
    } finally {
      setActualizandoEstado(false);
    }
  }

  async function handleConfirmarPin(e: React.FormEvent) {
    e.preventDefault();
    if (!orden?.id || pinInput.trim().length < 4) return;
    setActualizandoEstado(true);
    try {
      const res = await validarPinEntregaAction(orden.id, pinInput.trim(), "@admin");
      if (!res.success) {
        showToast(res.error || "PIN incorrecto", "error");
        return;
      }
      await enviarMensajeChatAction({
        ordenId: orden.id,
        remitente: "admin",
        mensaje: "🎉 ¡PIN validado! Tu pedido fue entregado y completado. Gracias por tu compra.",
        adminAlias: "Sistema",
      });
      showToast("Entrega validada con PIN", "success");
      setModoDespacho("none");
      setPinInput("");
      onOrderUpdated();
      await cargarMensajes(orden.id);
    } finally {
      setActualizandoEstado(false);
    }
  }

  if (!isOpen || !orden) return null;

  return (
    <div className="fixed inset-0 z-[80] flex justify-end bg-slate-950/80 backdrop-blur-sm animate-in fade-in">
      <div className="w-full max-w-2xl bg-slate-900 border-l border-slate-800 h-[100dvh] max-h-[100dvh] flex flex-col shadow-2xl animate-in slide-in-from-right duration-300 overflow-hidden select-text">
        {/* Encabezado del Drawer */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-800 bg-slate-900/95 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 flex items-center justify-center font-bold shrink-0">
              <MessageSquare className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-bold text-white text-sm sm:text-base">
                  Orden #{orden.numero}
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 uppercase">
                  {orden.estado}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                {esEntregaPersonal
                  ? "Entrega Personal / Retiro en Punto Acordado"
                  : "Envío por Agencia Courier"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-2 rounded-lg hover:bg-slate-800 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Contenido scrollable superior + chat */}
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="max-h-[42dvh] sm:max-h-none overflow-y-auto sm:overflow-visible shrink-0">
          {/* Ficha Resumen de la Orden */}
          <div className="p-3 sm:p-4 bg-slate-950/70 border-b border-slate-800 text-xs grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
            <div className="min-w-0">
              <span className="text-slate-400 block font-medium text-[11px]">Cliente</span>
              <span className="text-white font-semibold truncate block">{orden.cliente_nombre}</span>
              <span className="text-slate-400 text-[11px] block">{orden.cliente_telefono || "Sin tel."}</span>
            </div>

            <div className="min-w-0">
              <span className="text-slate-400 block font-medium text-[11px]">Entrega</span>
              <span className="text-cyan-400 font-bold uppercase block">
                {esEntregaPersonal ? "PERSONAL" : orden.metodo_entrega}
              </span>
              <span className="text-slate-400 text-[11px] truncate block">
                {orden.direccion_entrega || "Ocumare"}
              </span>
            </div>

            <div>
              <span className="text-slate-400 block font-medium text-[11px]">Modalidad</span>
              <span className="text-amber-400 font-bold uppercase block">
                {orden.modalidad_pago === "abono" ? "50% Abono" : "Pago Total"}
              </span>
              <span className="text-slate-400 text-[11px] block font-mono">
                Tasa: Bs. {parseFloat(orden.tasa_cambio_bcv || "0").toFixed(2)}
              </span>
            </div>

            <div>
              <span className="text-slate-400 block font-medium text-[11px]">Abonado</span>
              <span className="text-emerald-400 font-extrabold text-sm block font-mono">
                {formatoUSD(orden.modalidad_pago === "abono" ? orden.monto_inicial_usd : orden.total_usd)}
              </span>
              <span className="text-slate-400 text-[10px] block font-mono">
                ({formatoVES(orden.modalidad_pago === "abono" ? orden.monto_inicial_ves : orden.total_ves)})
              </span>
            </div>
          </div>

          {/* Panel de Comprobante de Pago Privado (Signed URL) */}
          <div className="p-3 sm:p-4 bg-slate-900/50 border-b border-slate-800 shrink-0">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                Comprobante de Pago
              </span>
              {signedUrl && (
                <a
                  href={signedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-cyan-400 hover:underline flex items-center gap-1"
                >
                  <span>Abrir original</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>

            {!orden.comprobante_url ? (
              <div className="p-3 rounded-xl bg-slate-950/60 border border-dashed border-slate-800 text-center text-xs text-slate-400">
                El cliente aún no ha adjuntado el capture de la transferencia o pago móvil.
              </div>
            ) : loadingComprobante ? (
              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center justify-center gap-2 text-xs text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
                <span>Generando enlace seguro del comprobante...</span>
              </div>
            ) : errorComprobante || !signedUrl ? (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorComprobante || "Comprobante no disponible."}</span>
              </div>
            ) : isPdf ? (
              <a
                href={signedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 p-3 rounded-xl bg-slate-950 border border-slate-700 text-cyan-300 text-xs font-semibold hover:border-cyan-500"
              >
                <FileText className="w-4 h-4" />
                <span>Comprobante PDF — Abrir documento</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            ) : (
              <div className="relative group rounded-xl overflow-hidden border border-slate-700 bg-slate-950 max-h-32 flex items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={signedUrl}
                  alt="Comprobante"
                  className="w-full h-32 object-contain cursor-pointer transition-transform group-hover:scale-105"
                  onClick={() => setZoomComprobante(true)}
                />
                <button
                  type="button"
                  onClick={() => setZoomComprobante(true)}
                  className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 flex items-center justify-center gap-2 text-white font-medium text-xs transition-opacity"
                >
                  <Eye className="w-4 h-4" />
                  <span>Hacer zoom</span>
                </button>
              </div>
            )}
          </div>

          {/* Acciones Rápidas según tipo de entrega */}
          <div className="p-3 bg-slate-950/40 border-b border-slate-800 space-y-2 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={
                  actualizandoEstado ||
                  orden.estado === "pagada" ||
                  orden.estado === "abono_verificado"
                }
                onClick={() =>
                  actualizarEstadoOrden(
                    "abono_verificado",
                    "✅ ¡Tu abono ha sido VERIFICADO y APROBADO! Tu encargo pasa a preparación."
                  )
                }
                className="flex-1 min-w-[130px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs active:scale-95 transition-all disabled:opacity-40"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Aprobar Abono</span>
              </button>

              {esEntregaPersonal ? (
                <>
                  <button
                    type="button"
                    disabled={actualizandoEstado || orden.estado === "en_preparacion"}
                    onClick={() =>
                      actualizarEstadoOrden(
                        "en_preparacion",
                        "📍 ¡Tu pedido está LISTO para retiro en el punto acordado! Ten a la mano tu PIN de entrega."
                      )
                    }
                    className="flex-1 min-w-[130px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-xs active:scale-95 transition-all disabled:opacity-40"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Listo para Retiro</span>
                  </button>

                  <button
                    type="button"
                    disabled={
                      actualizandoEstado ||
                      orden.estado === "entregado" ||
                      orden.estado === "completada"
                    }
                    onClick={() => setModoDespacho((m) => (m === "pin" ? "none" : "pin"))}
                    className="flex-1 min-w-[130px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-semibold text-xs active:scale-95 transition-all disabled:opacity-40"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Validar PIN</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={actualizandoEstado || orden.estado === "despachado"}
                    onClick={() => setModoDespacho((m) => (m === "guia" ? "none" : "guia"))}
                    className="flex-1 min-w-[130px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-xs active:scale-95 transition-all disabled:opacity-40"
                  >
                    <Truck className="w-3.5 h-3.5" />
                    <span>Asignar Guía</span>
                  </button>

                  <button
                    type="button"
                    disabled={
                      actualizandoEstado ||
                      orden.estado === "completada" ||
                      orden.estado === "entregado"
                    }
                    onClick={() =>
                      actualizarEstadoOrden(
                        "entregado",
                        "🎉 ¡Pedido marcado como ENTREGADO! Muchas gracias por tu compra."
                      )
                    }
                    className="py-2 px-3 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-300 font-semibold text-xs transition-colors disabled:opacity-40"
                  >
                    Entregado
                  </button>
                </>
              )}
            </div>

            {/* Formulario inline de Guía Courier */}
            {modoDespacho === "guia" && !esEntregaPersonal && (
              <form
                onSubmit={handleConfirmarGuia}
                className="p-3 rounded-xl bg-slate-900 border border-cyan-500/30 flex flex-wrap items-center gap-2"
              >
                <select
                  value={empresaGuia}
                  onChange={(e) => setEmpresaGuia(e.target.value)}
                  className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs"
                >
                  <option value="Zoom">Zoom</option>
                  <option value="MRW">MRW</option>
                  <option value="Tealca">Tealca</option>
                </select>
                <input
                  type="text"
                  required
                  value={numeroGuia}
                  onChange={(e) => setNumeroGuia(e.target.value)}
                  placeholder="Número de guía..."
                  className="flex-1 min-w-[140px] px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs"
                />
                <button
                  type="submit"
                  disabled={actualizandoEstado || !numeroGuia.trim()}
                  className="px-3 py-2 rounded-lg bg-cyan-600 text-white font-bold text-xs disabled:opacity-50"
                >
                  Guardar
                </button>
              </form>
            )}

            {/* Formulario inline de PIN Personal */}
            {modoDespacho === "pin" && esEntregaPersonal && (
              <form
                onSubmit={handleConfirmarPin}
                className="p-3 rounded-xl bg-slate-900 border border-purple-500/30 flex flex-wrap items-center gap-2"
              >
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  required
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/[^0-9]/g, ""))}
                  placeholder="PIN 4 dígitos del cliente"
                  className="flex-1 min-w-[140px] px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono text-sm tracking-widest text-center"
                />
                <button
                  type="submit"
                  disabled={actualizandoEstado || pinInput.length < 4}
                  className="px-3.5 py-2 rounded-lg bg-purple-600 text-white font-bold text-xs disabled:opacity-50"
                >
                  Validar y Entregar
                </button>
              </form>
            )}
          </div>
          </div>

          {/* Área de Mensajes del Chat en Tiempo Real */}
          <div className="flex-1 min-h-0 p-4 overflow-y-auto space-y-3 bg-gradient-to-b from-slate-900 to-slate-950">
            {mensajes.length === 0 ? (
              <div className="text-center py-10 text-slate-500 text-xs">
                <MessageSquare className="w-8 h-8 mx-auto mb-2 opacity-50" />
                <p>No hay mensajes en este chat aún.</p>
                <p className="text-[11px] text-slate-600 mt-1">
                  Escribe un mensaje para coordinar la entrega o el pago con el comprador.
                </p>
              </div>
            ) : (
              mensajes.map((m) => {
                const esAdmin = m.emisor_tipo === "admin";
                return (
                  <div
                    key={m.id}
                    className={`flex flex-col ${esAdmin ? "items-end" : "items-start"}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs shadow-md ${
                        esAdmin
                          ? "bg-cyan-600 text-white rounded-tr-none"
                          : "bg-slate-800 text-slate-100 rounded-tl-none border border-slate-700"
                      }`}
                    >
                      <span className="block text-[10px] font-bold opacity-75 mb-0.5">
                        {esAdmin ? m.atendido_por_alias || "Tú (Admin)" : orden.cliente_nombre || "Cliente"}
                      </span>
                      {m.contenido && <p className="whitespace-pre-wrap break-words">{m.contenido}</p>}
                      {m.adjunto_url && (
                        <a
                          href={m.adjunto_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1.5 inline-block text-[11px] underline text-cyan-200"
                        >
                          Ver archivo adjunto
                        </a>
                      )}
                      <span className="block text-[9px] opacity-60 text-right mt-1 font-mono">
                        {new Date(m.created_at).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Input de Chat sticky con safe-area y colchón para barra de 3 botones Android */}
        <form
          onSubmit={enviarMensaje}
          className="p-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] bg-slate-900 border-t border-slate-800 flex items-center gap-2 shrink-0"
        >
          <input
            type="text"
            value={nuevoMensaje}
            onChange={(e) => setNuevoMensaje(e.target.value)}
            onFocus={() => setTimeout(() => scrollToBottom(), 150)}
            placeholder="Escribe una respuesta al comprador..."
            className="flex-1 min-w-0 px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white text-sm sm:text-xs focus:outline-none focus:border-cyan-500"
          />
          <button
            type="submit"
            disabled={enviando || !nuevoMensaje.trim()}
            className="p-2.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl active:scale-95 transition-all disabled:opacity-40 shrink-0"
            title="Enviar mensaje"
          >
            {enviando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </button>
        </form>
      </div>

      {/* Modal Zoom del Comprobante */}
      {zoomComprobante && signedUrl && !isPdf && (
        <div
          className="fixed inset-0 z-[85] bg-black/90 backdrop-blur-md flex items-center justify-center p-4 cursor-pointer"
          onClick={() => setZoomComprobante(false)}
        >
          <div className="relative max-w-3xl max-h-[90vh]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={signedUrl}
              alt="Comprobante en alta resolución"
              className="max-w-full max-h-[85vh] object-contain rounded-xl border border-slate-700 shadow-2xl"
            />
            <button
              type="button"
              onClick={() => setZoomComprobante(false)}
              className="absolute -top-3 -right-3 bg-slate-800 text-white p-2 rounded-full border border-slate-600 shadow"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
