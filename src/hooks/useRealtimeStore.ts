"use client";

import { useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";

export type RealtimeTable =
  | "productos"
  | "categorias"
  | "configuracion_tienda"
  | "ordenes"
  | "pedidos"
  | "puntos_entrega"
  | "cuentas_bancarias"
  | "canales_contacto"
  | "chat_mensajes"
  | "finanzas_movimientos"
  | "auditoria_logs"
  | "errores_sistema"
  | "resenas";

interface RealtimeHandler {
  table: RealtimeTable;
  onChange: (payload: any) => void;
}

/**
 * Hook centralizado para suscribirse a cambios en tiempo real de Supabase.
 * Mantiene la sincronización instantánea entre Comprador, Admin y futura App Móvil.
 */
export function useRealtimeStore(channelName: string, handlers: RealtimeHandler[]) {
  const handlersRef = useRef<RealtimeHandler[]>(handlers);
  handlersRef.current = handlers;

  const tablesKey = handlers.map((h) => h.table).sort().join(",");

  useEffect(() => {
    if (!tablesKey) return;

    const supabase = createClient();
    const channel = supabase.channel(channelName);

    const uniqueTables = Array.from(new Set(handlersRef.current.map((h) => h.table)));
    for (const table of uniqueTables) {
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        (payload) => {
          handlersRef.current
            .filter((h) => h.table === table)
            .forEach((h) => h.onChange(payload));
        }
      );
    }

    channel.subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [channelName, tablesKey]);
}
