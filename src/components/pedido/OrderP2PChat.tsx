"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  Send,
  Image as ImageIcon,
  MessageSquare,
  CheckCircle2,
  Paperclip,
  X,
  Eye,
  Upload,
  Loader2,
  AlertCircle,
  Lock,
  RefreshCw,
  Clock,
  WifiOff,
} from "lucide-react";
import { OrdenRow } from "@/types/database.types";
import { createClient } from "@/lib/supabase/client";
import { subirComprobantePago } from "@/services/orders.service";
import {
  adjuntarComprobanteClienteAction,
  enviarMensajeChatAction,
} from "@/actions/orders";
import {
  encolarComprobantePendiente,
  obtenerComprobantesPendientesPorOrden,
  eliminarComprobantePendiente,
  actualizarIntentoComprobante,
  ComprobantePendiente,
} from "@/lib/receipt-queue";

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

interface OrderP2PChatProps {
  orden: OrdenRow;
  onOrderUpdated: () => void;
  onLastActivity?: (isoDate: string) => void;
}

export function OrderP2PChat({ orden, onOrderUpdated, onLastActivity }: OrderP2PChatProps) {
  const [mensajes, setMensajes] = useState<ChatMensajeP2P[]>([]);
  const [nuevoMensaje, setNuevoMensaje] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [errorChat, setErrorChat] = useState<string | null>(null);
  const [modalComprobanteOpen, setModalComprobanteOpen] = useState(false);
  const [archivoComprobante, setArchivoComprobante] = useState<File | null>(null);
  const [guardandoComprobante, setGuardandoComprobante] = useState(false);
  const [errorComprobante, setErrorComprobante] = useState<string | null>(null);
  const [zoomComprobante, setZoomComprobante] = useState(false);
  const [pendientesCola, setPendientesCola] = useState<ComprobantePendiente[]>([]);
  const [reintentandoCola, setReintentandoCola] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const supabase = createClient();

  const esUrlPublica =
    Boolean(orden.comprobante_url) &&
    /^https?:\/\//i.test(orden.comprobante_url || "") &&
    !(orden.comprobante_url || "").includes("/comprobantes/");

  useEffect(() => {
    if (!orden?.id) return;

    cargarMensajes(orden.id);

    const channel = supabase
      .channel(`chat_p2p_cliente_${orden.id}`)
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
  }, [orden?.id]);

  useEffect(() => {
    scrollToBottom();
    if (mensajes.length > 0) {
      const ultimo = mensajes[mensajes.length - 1]?.created_at;
      if (ultimo) onLastActivity?.(ultimo);
    }
  }, [mensajes, onLastActivity]);

  const cargarPendientesCola = React.useCallback(async () => {
    if (!orden?.id) return;
    const list = await obtenerComprobantesPendientesPorOrden(orden.id);
    setPendientesCola(list);
  }, [orden?.id]);

  const procesarReintentoComprobante = React.useCallback(
    async (item: ComprobantePendiente) => {
      if (!orden?.id) return false;
      setReintentandoCola(true);
      try {
        const fileObj = new File([item.blob], item.fileName, {
          type: item.mimeType || item.blob.type || "image/jpeg",
        });
        const { path, error: uploadErr } = await subirComprobantePago(supabase, fileObj);
        if (uploadErr || !path) {
          await actualizarIntentoComprobante(
            item.id,
            item.intentos + 1,
            uploadErr || "Error de red al subir"
          );
          await cargarPendientesCola();
          return false;
        }

        const res = await adjuntarComprobanteClienteAction(orden.id, path);
        if (!res.success) {
          await actualizarIntentoComprobante(
            item.id,
            item.intentos + 1,
            res.error || "No se pudo vincular el comprobante"
          );
          await cargarPendientesCola();
          return false;
        }

        await eliminarComprobantePendiente(item.id);
        await cargarPendientesCola();
        onOrderUpdated();
        await cargarMensajes(orden.id);
        return true;
      } catch (err: any) {
        await actualizarIntentoComprobante(
          item.id,
          item.intentos + 1,
          err?.message || "Fallo de conexión"
        );
        await cargarPendientesCola();
        return false;
      } finally {
        setReintentandoCola(false);
      }
    },
    [orden?.id, supabase, cargarPendientesCola, onOrderUpdated]
  );

  useEffect(() => {
    cargarPendientesCola();
    const onQueueUpdated = () => cargarPendientesCola();
    const onOnline = async () => {
      const list = await obtenerComprobantesPendientesPorOrden(orden?.id || "");
      for (const item of list) {
        await procesarReintentoComprobante(item);
      }
    };
    window.addEventListener("ocumare:receipt-queue-updated", onQueueUpdated);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("ocumare:receipt-queue-updated", onQueueUpdated);
      window.removeEventListener("online", onOnline);
    };
  }, [cargarPendientesCola, orden?.id, procesarReintentoComprobante]);

  function scrollToBottom() {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }

  async function cargarMensajes(ordenId: string) {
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
      console.error("Error al cargar chat:", err);
    }
  }

  async function enviarMensaje(e: React.FormEvent) {
    e.preventDefault();
    const texto = nuevoMensaje.trim();
    if (!texto || enviando || !orden?.id) return;

    setEnviando(true);
    setErrorChat(null);
    setNuevoMensaje("");

    try {
      const res = await enviarMensajeChatAction({
        ordenId: orden.id,
        remitente: "cliente",
        mensaje: texto,
      });

      if (!res.success) {
        setErrorChat(res.error || "No se pudo enviar el mensaje.");
        setNuevoMensaje(texto);
        return;
      }

      if (res.data) {
        const msg = res.data as ChatMensajeP2P;
        setMensajes((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      }
    } catch {
      setErrorChat("Error de conexión al enviar el mensaje.");
      setNuevoMensaje(texto);
    } finally {
      setEnviando(false);
    }
  }

  async function guardarComprobante(e: React.FormEvent) {
    e.preventDefault();
    if (!archivoComprobante || !orden?.id) return;

    setGuardandoComprobante(true);
    setErrorComprobante(null);

    try {
      const { path, error: uploadErr } = await subirComprobantePago(supabase, archivoComprobante);
      if (uploadErr || !path) {
        await encolarComprobantePendiente({
          ordenId: orden.id,
          codigoOrden: orden.numero,
          file: archivoComprobante,
          fileName: archivoComprobante.name,
          mimeType: archivoComprobante.type,
          ultimoError: uploadErr || "Error de conexión",
        });
        await cargarPendientesCola();
        setModalComprobanteOpen(false);
        setArchivoComprobante(null);
        return;
      }

      const res = await adjuntarComprobanteClienteAction(orden.id, path);
      if (!res.success) {
        await encolarComprobantePendiente({
          ordenId: orden.id,
          codigoOrden: orden.numero,
          file: archivoComprobante,
          fileName: archivoComprobante.name,
          mimeType: archivoComprobante.type,
          ultimoError: res.error || "No se pudo vincular el comprobante",
        });
        await cargarPendientesCola();
        setModalComprobanteOpen(false);
        setArchivoComprobante(null);
        return;
      }

      setModalComprobanteOpen(false);
      setArchivoComprobante(null);
      onOrderUpdated();
      await cargarMensajes(orden.id);
    } catch {
      await encolarComprobantePendiente({
        ordenId: orden.id,
        codigoOrden: orden.numero,
        file: archivoComprobante,
        fileName: archivoComprobante.name,
        mimeType: archivoComprobante.type,
        ultimoError: "Caída de red o timeout al subir",
      });
      await cargarPendientesCola();
      setModalComprobanteOpen(false);
      setArchivoComprobante(null);
    } finally {
      setGuardandoComprobante(false);
    }
  }

  const ultimaActualizacionIso =
    mensajes.length > 0
      ? mensajes[mensajes.length - 1].created_at
      : orden.updated_at || orden.created_at;

  return (
    <div id="chat-p2p" className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl flex flex-col h-[min(560px,72dvh)]">
      {/* Encabezado del Chat */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-800 bg-slate-900/90 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 flex items-center justify-center font-bold shrink-0">
            <MessageSquare className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h4 className="font-bold text-white text-sm truncate">
              Chat Directo con el Vendedor (P2P)
            </h4>
            <div className="flex flex-wrap items-center gap-2 text-[10px]">
              <span className="text-emerald-400 font-mono flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Canal en Tiempo Real
              </span>
              <span className="text-slate-500">•</span>
              <span className="text-slate-400 font-mono flex items-center gap-1">
                <Clock className="w-3 h-3 text-cyan-400" />
                Última act.:{" "}
                {new Date(ultimaActualizacionIso).toLocaleTimeString("es-VE", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setErrorComprobante(null);
            setModalComprobanteOpen(true);
          }}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 text-xs font-semibold transition-all shrink-0"
        >
          <ImageIcon className="w-3.5 h-3.5" />
          <span>{orden.comprobante_url ? "Actualizar Capture" : "Adjuntar Capture"}</span>
        </button>
      </div>

      {/* Banner de Comprobante en Cola IndexedDB (Pendiente de Reintento) */}
      {pendientesCola.length > 0 && (
        <div className="px-4 py-2.5 bg-amber-950/50 border-b border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-2 text-amber-200 min-w-0">
            <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <span className="font-bold block truncate">
                Capture guardado localmente ({pendientesCola[0].fileName}) — Pendiente de reintento
              </span>
              <span className="text-[10px] text-amber-300/80 font-mono block">
                Intentos: {pendientesCola[0].intentos} · Se reintentará al recuperar señal
              </span>
            </div>
          </div>
          <button
            type="button"
            disabled={reintentandoCola}
            onClick={() => procesarReintentoComprobante(pendientesCola[0])}
            className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] flex items-center gap-1.5 shrink-0 disabled:opacity-60"
          >
            <RefreshCw className={`w-3 h-3 ${reintentandoCola ? "animate-spin" : ""}`} />
            <span>{reintentandoCola ? "Subiendo..." : "Reintentar subida"}</span>
          </button>
        </div>
      )}

      {/* Banner de Comprobante Adjunto */}
      {orden.comprobante_url && (
        <div className="px-4 py-2.5 bg-emerald-950/30 border-b border-emerald-500/20 flex items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-2 text-emerald-300 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="truncate">
              Comprobante adjuntado. Protegido para verificación del vendedor.
            </span>
          </div>
          {esUrlPublica ? (
            <button
              type="button"
              onClick={() => setZoomComprobante(true)}
              className="text-cyan-400 hover:underline flex items-center gap-1 text-[11px] shrink-0"
            >
              <Eye className="w-3 h-3" />
              <span>Ver</span>
            </button>
          ) : (
            <span className="text-[10px] text-emerald-400/90 flex items-center gap-1 font-mono shrink-0">
              <Lock className="w-3 h-3" />
              Privado
            </span>
          )}
        </div>
      )}

      {/* Área de Mensajes */}
      <div className="flex-1 min-h-0 p-4 overflow-y-auto space-y-3 bg-gradient-to-b from-slate-900 to-slate-950 select-text">
        {mensajes.length === 0 ? (
          <div className="text-center py-12 text-slate-500 text-xs">
            <MessageSquare className="w-8 h-8 mx-auto mb-2 opacity-40" />
            <p>Inicia la conversación con el vendedor.</p>
            <p className="text-[11px] text-slate-600 mt-1">
              Puedes preguntar por el avance de tu encargo o coordinar la entrega.
            </p>
          </div>
        ) : (
          mensajes.map((m) => {
            const esCliente = m.emisor_tipo === "cliente";
            return (
              <div
                key={m.id}
                className={`flex flex-col ${esCliente ? "items-end" : "items-start"}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-2 text-xs shadow-md ${
                    esCliente
                      ? "bg-cyan-600 text-white rounded-tr-none"
                      : "bg-slate-800 text-slate-100 rounded-tl-none border border-slate-700"
                  }`}
                >
                  <span className="block text-[10px] font-bold opacity-75 mb-0.5">
                    {esCliente ? "Tú" : m.atendido_por_alias || "Vendedor"}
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

      {errorChat && (
        <div className="px-4 py-2 bg-red-500/15 border-t border-red-500/30 text-red-300 text-xs flex items-center gap-2 shrink-0">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{errorChat}</span>
        </div>
      )}

      {/* Input de Chat */}
      <form
        onSubmit={enviarMensaje}
        className="p-3 bg-slate-900 border-t border-slate-800 flex items-center gap-2 shrink-0"
      >
        <button
          type="button"
          onClick={() => {
            setErrorComprobante(null);
            setModalComprobanteOpen(true);
          }}
          className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors"
          title="Adjuntar comprobante"
        >
          <Paperclip className="w-4 h-4" />
        </button>

        <input
          type="text"
          value={nuevoMensaje}
          onChange={(e) => setNuevoMensaje(e.target.value)}
          placeholder="Escribe un mensaje al vendedor..."
          className="flex-1 min-w-0 px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white text-sm sm:text-xs focus:outline-none focus:border-cyan-500"
        />

        <button
          type="submit"
          disabled={enviando || !nuevoMensaje.trim()}
          className="p-2.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl active:scale-95 transition-all disabled:opacity-40 shrink-0"
          title="Enviar"
        >
          {enviando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </button>
      </form>

      {/* Modal para subir archivo de comprobante */}
      {modalComprobanteOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/80 backdrop-blur-sm"
          onClick={() => setModalComprobanteOpen(false)}
        >
          <div
            className="bg-slate-900 border-t sm:border border-slate-700 rounded-t-3xl sm:rounded-2xl w-full sm:max-w-md max-h-[90dvh] flex flex-col shadow-2xl relative"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between shrink-0">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-cyan-400" />
                Adjuntar Capture de Pago
              </h3>
              <button
                type="button"
                onClick={() => setModalComprobanteOpen(false)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={guardarComprobante}
              className="p-6 space-y-4 overflow-y-auto flex-1 min-h-0 pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
            >
              {errorComprobante && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs">
                  {errorComprobante}
                </div>
              )}

              <label className="flex flex-col items-center justify-center gap-2 p-6 rounded-2xl border-2 border-dashed border-slate-700 hover:border-cyan-500/60 bg-slate-950/70 cursor-pointer transition-colors text-center">
                <Upload className="w-6 h-6 text-cyan-400" />
                <span className="text-xs font-semibold text-white">
                  {archivoComprobante ? archivoComprobante.name : "Seleccionar imagen o PDF (máx 5MB)"}
                </span>
                <span className="text-[11px] text-slate-400">
                  JPG, PNG, WEBP o PDF — se guarda en bóveda privada
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  className="hidden"
                  onChange={(e) => setArchivoComprobante(e.target.files?.[0] || null)}
                />
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalComprobanteOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-700 text-slate-300 text-xs hover:bg-slate-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={guardandoComprobante || !archivoComprobante}
                  className="px-4 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-xs active:scale-95 disabled:opacity-50 flex items-center gap-1.5"
                >
                  {guardandoComprobante && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {guardandoComprobante ? "Subiendo..." : "Subir Comprobante"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Zoom del Comprobante (solo si es URL pública legacy) */}
      {zoomComprobante && esUrlPublica && orden.comprobante_url && (
        <div
          className="fixed inset-0 z-[85] bg-black/90 backdrop-blur-md flex items-center justify-center p-4 cursor-pointer"
          onClick={() => setZoomComprobante(false)}
        >
          <div className="relative max-w-3xl max-h-[90vh]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={orden.comprobante_url}
              alt="Comprobante en grande"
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
