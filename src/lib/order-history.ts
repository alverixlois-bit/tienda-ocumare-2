"use client";

export interface PedidoLocalItem {
  id: string;
  codigo_orden: string;
  fecha: string;
  total_usd: number;
  estatus: string;
  updated_at?: string;
}

const STORAGE_KEY = "ocumare_mis_pedidos_v1";
const LAST_ORDER_KEY = "ultimo_pedido_numero";
const MAX_LOCAL_ORDERS = 25;

export function obtenerPedidosLocales(): PedidoLocalItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && (item.id || item.codigo_orden))
      .sort(
        (a, b) =>
          new Date(b.fecha || 0).getTime() - new Date(a.fecha || 0).getTime()
      );
  } catch {
    return [];
  }
}

export function guardarPedidoLocal(item: PedidoLocalItem): PedidoLocalItem[] {
  if (typeof window === "undefined") return [];
  try {
    const actuales = obtenerPedidosLocales();
    const codigoNorm = (item.codigo_orden || item.id).trim();
    const filtrados = actuales.filter(
      (p) =>
        p.id !== item.id &&
        p.codigo_orden.toUpperCase() !== codigoNorm.toUpperCase()
    );

    const nuevo: PedidoLocalItem = {
      id: item.id || codigoNorm,
      codigo_orden: codigoNorm,
      fecha: item.fecha || new Date().toISOString(),
      total_usd: Number(item.total_usd || 0),
      estatus: item.estatus || "pendiente_abono",
      updated_at: item.updated_at || new Date().toISOString(),
    };

    const actualizado = [nuevo, ...filtrados].slice(0, MAX_LOCAL_ORDERS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(actualizado));
    localStorage.setItem(LAST_ORDER_KEY, nuevo.codigo_orden);
    window.dispatchEvent(new CustomEvent("ocumare:pedidos-updated"));
    return actualizado;
  } catch {
    return [];
  }
}

export function eliminarPedidoLocal(identificador: string): PedidoLocalItem[] {
  if (typeof window === "undefined") return [];
  try {
    const actuales = obtenerPedidosLocales();
    const actualizado = actuales.filter(
      (p) => p.id !== identificador && p.codigo_orden !== identificador
    );
    localStorage.setItem(STORAGE_KEY, JSON.stringify(actualizado));
    window.dispatchEvent(new CustomEvent("ocumare:pedidos-updated"));
    return actualizado;
  } catch {
    return [];
  }
}
