"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Send,
  MessageSquare,
  Users,
  Search,
  Paperclip,
  RefreshCw,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { enviarMensajeChatAction } from "@/actions/orders";
import { listarOrdenes } from "@/services/orders.service";
import { useRealtimeStore } from "@/hooks/useRealtimeStore";

interface ChatItem {
  id: string;
  titulo: string;
  subtitulo: string;
  estadoBadge: string;
  hora: string;
}

interface MensajeChatReal {
  id: string;
  canal_tipo: "cliente_p2p" | "interno_admin";
  orden_id: string | null;
  emisor_tipo: "cliente" | "admin";
  contenido: string | null;
  adjunto_url: string | null;
  adjunto_tipo: string | null;
  atendido_por_alias: string | null;
  created_at: string;
}

interface AdminOnline {
  id: string;
  alias: string;
  nombre: string;
  en_linea: boolean;
}

interface BifurcatedChatTabProps {
  initialOrdenId?: string | null;
  showToast: (msg: string, type: "success" | "error" | "info") => void;
}

export function BifurcatedChatTab({ initialOrdenId, showToast }: BifurcatedChatTabProps) {
  const [activeMode, setActiveMode] = useState<"clientes" | "interno">("interno");
  const [chatSeleccionadoId, setChatSeleccionadoId] = useState<string>(initialOrdenId || "");
  const [adminAlias, setAdminAlias] = useState<string>("");
  const [adminsReales, setAdminsReales] = useState<AdminOnline[]>([]);
  const [busqueda, setBusqueda] = useState("");
  const [listaClientes, setListaClientes] = useState<ChatItem[]>([]);
  const [mensajes, setMensajes] = useState<MensajeChatReal[]>([]);
  const [textoInput, setTextoInput] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [subiendoArchivo, setSubiendoArchivo] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const supabase = createClient();

  const cargarAdminsYChats = useCallback(async () => {
    const sb = supabase as any;
    const [{ data: authData }, { data: perfiles }, ordenesRes] = await Promise.all([
      supabase.auth.getUser(),
      sb.from("perfiles_admin").select("id, alias, nombre, en_linea").order("alias"),
      listarOrdenes(supabase),
    ]);

    if (Array.isArray(perfiles)) {
      setAdminsReales(
        perfiles.map((p: any) => ({
          id: p.id,
          alias: p.alias || p.nombre,
          nombre: p.nombre,
          en_linea: Boolean(p.en_linea),
        }))
      );
      const yo = perfiles.find((p: any) => p.id === authData?.user?.id);
      if (yo) setAdminAlias(yo.alias || yo.nombre);
    }

    if (!ordenesRes.error) {
      setListaClientes(
        ordenesRes.data.map((o) => ({
          id: o.id,
          titulo: `${o.cliente_nombre} (${o.numero})`,
          subtitulo: `Estado: ${o.estado}`,
          estadoBadge: o.estado,
          hora: new Date(o.created_at).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
        }))
      );
    }
  }, [supabase]);

  const cargarMensajes = useCallback(async () => {
    const sb = supabase as any;
    let query = sb
      .from("chat_mensajes")
      .select("*")
      .order("created_at", { ascending: true })
      .limit(200);

    if (activeMode === "interno") {
      query = query.eq("canal_tipo", "interno_admin");
    } else if (chatSeleccionadoId) {
      query = query.eq("canal_tipo", "cliente_p2p").eq("orden_id", chatSeleccionadoId);
    } else {
      setMensajes([]);
      return;
    }

    const { data, error } = await query;
    if (error) {
      showToast(`Error cargando mensajes: ${error.message}`, "error");
      setMensajes([]);
      return;
    }
    setMensajes(Array.isArray(data) ? data : []);
    setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
  }, [supabase, activeMode, chatSeleccionadoId, showToast]);

  useEffect(() => {
    cargarAdminsYChats();
  }, [cargarAdminsYChats]);

  useEffect(() => {
    cargarMensajes();
  }, [cargarMensajes]);

  useRealtimeStore("admin-chat-mensajes-realtime", [
    { table: "chat_mensajes", onChange: () => { cargarMensajes(); } },
    { table: "ordenes", onChange: () => { cargarAdminsYChats(); } },
  ]);

  async function handleEnviar(e: React.FormEvent) {
    e.preventDefault();
    const texto = textoInput.trim();
    if (!texto || enviando) return;
    if (activeMode === "clientes" && !chatSeleccionadoId) {
      showToast("Selecciona una orden primero.", "info");
      return;
    }

    setEnviando(true);
    setTextoInput("");
    try {
      const sb = supabase as any;
      if (activeMode === "interno") {
        const { data: userData } = await supabase.auth.getUser();
        const { error } = await sb.from("chat_mensajes").insert({
          canal_tipo: "interno_admin",
          canal_interno: "general",
          emisor_tipo: "admin",
          admin_id: null,
          contenido: texto,
          atendido_por_alias: adminAlias || userData?.user?.email || "admin",
        });
        if (error) throw error;
      } else {
        const res = await enviarMensajeChatAction({
          ordenId: chatSeleccionadoId,
          remitente: "admin",
          adminAlias: adminAlias || "admin",
          mensaje: texto,
        });
        if (!res.success) throw new Error(res.error);
      }
      cargarMensajes();
    } catch (err: any) {
      showToast(err?.message || "No se pudo enviar el mensaje", "error");
      setTextoInput(texto);
    } finally {
      setEnviando(false);
    }
  }

  async function handleSubirAdjunto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setSubiendoArchivo(true);
    try {
      const { subirMultimediaProducto } = await import("@/services/catalog.service");
      const tipo = file.type.startsWith("video") ? "video" : "imagen";
      const { url, error } = await subirMultimediaProducto(supabase, file, tipo);
      if (error || !url) throw new Error(error || "No se pudo subir adjunto");

      const sb = supabase as any;
      if (activeMode === "interno") {
        const { error: insErr } = await sb.from("chat_mensajes").insert({
          canal_tipo: "interno_admin",
          canal_interno: "general",
          emisor_tipo: "admin",
          contenido: file.name,
          adjunto_url: url,
          adjunto_tipo: tipo,
          atendido_por_alias: adminAlias || "admin",
        });
        if (insErr) throw insErr;
      } else if (chatSeleccionadoId) {
        const res = await enviarMensajeChatAction({
          ordenId: chatSeleccionadoId,
          remitente: "admin",
          adminAlias: adminAlias || "admin",
          archivoUrl: url,
          tipoArchivo: tipo,
          mensaje: file.name,
        });
        if (!res.success) throw new Error(res.error);
      }
      showToast("Archivo enviado", "success");
      cargarMensajes();
    } catch (err: any) {
      showToast(err?.message || "Error subiendo archivo", "error");
    } finally {
      setSubiendoArchivo(false);
      e.target.value = "";
    }
  }

  const chatsFiltrados = listaClientes.filter((c) =>
    !busqueda.trim() || c.titulo.toLowerCase().includes(busqueda.toLowerCase())
  );

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden flex flex-col min-h-[380px] h-[calc(100dvh-12.5rem-env(safe-area-inset-bottom))] max-h-[100dvh]">
      {/* Barra superior */}
      <div className="p-3 sm:p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-950/60">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveMode("interno")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
              activeMode === "interno"
                ? "bg-[#064E3B] text-[#84CC16]"
                : "bg-slate-800 text-slate-400 hover:text-white"
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Equipo Interno</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveMode("clientes")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
              activeMode === "clientes"
                ? "bg-[#064E3B] text-[#84CC16]"
                : "bg-slate-800 text-slate-400 hover:text-white"
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Clientes ({listaClientes.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-400">Sesión real:</span>
          <span className="px-2.5 py-1 rounded-xl border border-slate-700 bg-slate-900 text-[#84CC16] font-mono font-bold">
            {adminAlias || "Cargando..."}
          </span>
          <button
            type="button"
            onClick={() => { cargarAdminsYChats(); cargarMensajes(); }}
            className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white"
            title="Recargar"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 flex-1 min-h-0">
        {/* Panel lateral real */}
        <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-slate-800 bg-slate-950/50 overflow-y-auto p-3 space-y-2 max-h-48 md:max-h-none">
          {activeMode === "interno" ? (
            <>
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider px-1 block">
                Administradores Registrados ({adminsReales.length})
              </span>
              {adminsReales.length === 0 ? (
                <p className="text-xs text-slate-500 px-1">Sin perfiles registrados.</p>
              ) : (
                adminsReales.map((a) => (
                  <div
                    key={a.id}
                    className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center gap-2 text-xs"
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        a.en_linea ? "bg-emerald-400" : "bg-slate-600"
                      }`}
                    />
                    <span className="text-slate-200 font-mono truncate">{a.alias}</span>
                    <span className="text-[10px] text-slate-500 ml-auto shrink-0">
                      {a.en_linea ? "En línea" : "Desconectado"}
                    </span>
                  </div>
                ))
              )}
            </>
          ) : (
            <>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Buscar orden..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white outline-none"
                />
              </div>
              {chatsFiltrados.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">
                  Aún no hay pedidos con chat.
                </p>
              ) : (
                chatsFiltrados.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setChatSeleccionadoId(c.id)}
                    className={`w-full text-left p-3 rounded-xl border text-xs transition-colors ${
                      chatSeleccionadoId === c.id
                        ? "bg-slate-800 border-[#84CC16]/50 text-white"
                        : "bg-slate-900/60 border-slate-800 text-slate-300 hover:bg-slate-800/50"
                    }`}
                  >
                    <div className="font-bold truncate">{c.titulo}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5 flex justify-between">
                      <span>{c.subtitulo}</span>
                      <span>{c.hora}</span>
                    </div>
                  </button>
                ))
              )}
            </>
          )}
        </div>

        {/* Ventana de mensajes */}
        <div className="md:col-span-8 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {mensajes.length === 0 ? (
              <div className="h-full flex items-center justify-center text-slate-500 text-xs text-center">
                No hay mensajes en este canal todavía. Escribe el primero abajo.
              </div>
            ) : (
              mensajes.map((m) => {
                const esAdmin = m.emisor_tipo === "admin";
                return (
                  <div
                    key={m.id}
                    className={`flex flex-col ${esAdmin ? "items-end" : "items-start"}`}
                  >
                    <span className="text-[10px] text-slate-500 mb-0.5 font-mono">
                      {esAdmin ? m.atendido_por_alias || "Admin" : "Cliente"} ·{" "}
                      {new Date(m.created_at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    <div
                      className={`max-w-[85%] px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm ${
                        esAdmin
                          ? "bg-[#064E3B] text-white border border-[#0D6E53]"
                          : "bg-slate-800 text-slate-100 border border-slate-700"
                      }`}
                    >
                      {m.adjunto_url && m.adjunto_tipo === "imagen" && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={m.adjunto_url}
                          alt="Adjunto"
                          className="max-w-xs rounded-xl mb-2"
                        />
                      )}
                      {m.contenido && <p className="whitespace-pre-wrap">{m.contenido}</p>}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          <form
            onSubmit={handleEnviar}
            className="p-3 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-slate-800 bg-slate-950 flex items-center gap-2 shrink-0"
          >
            <label className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer shrink-0">
              <Paperclip className="w-4 h-4" />
              <input
                type="file"
                accept="image/*,video/mp4,video/webm"
                className="hidden"
                disabled={subiendoArchivo}
                onChange={handleSubirAdjunto}
              />
            </label>
            <input
              type="text"
              value={textoInput}
              onChange={(e) => setTextoInput(e.target.value)}
              placeholder={
                activeMode === "interno"
                  ? "Escribir mensaje al equipo..."
                  : "Responder al cliente..."
              }
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs sm:text-sm outline-none focus:border-[#84CC16]"
            />
            <button
              type="submit"
              disabled={enviando || !textoInput.trim()}
              className="p-2.5 px-4 rounded-xl bg-[#84CC16] hover:bg-[#65A30D] text-[#14532D] font-bold text-xs flex items-center gap-1.5 disabled:opacity-50 shrink-0"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Enviar</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
