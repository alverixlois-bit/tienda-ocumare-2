"use client";

export interface ComprobantePendiente {
  id: string;
  ordenId: string;
  codigoOrden: string;
  blob: Blob;
  fileName: string;
  mimeType: string;
  timestamp: number;
  intentos: number;
  ultimoError?: string;
}

const DB_NAME = "ocumare_receipts_db";
const DB_VERSION = 1;
const STORE_NAME = "pending_receipts";

function abrirDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      reject(new Error("IndexedDB no disponible"));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("ordenId", "ordenId", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Error abriendo IndexedDB"));
  });
}

export async function encolarComprobantePendiente(params: {
  ordenId: string;
  codigoOrden: string;
  file: Blob;
  fileName: string;
  mimeType: string;
  ultimoError?: string;
}): Promise<ComprobantePendiente | null> {
  try {
    const db = await abrirDb();
    const existentes = await obtenerComprobantesPendientesPorOrden(params.ordenId);
    const registro: ComprobantePendiente = {
      id: existentes[0]?.id || `rec_${params.ordenId}_${Date.now()}`,
      ordenId: params.ordenId,
      codigoOrden: params.codigoOrden,
      blob: params.file,
      fileName: params.fileName,
      mimeType: params.mimeType || params.file.type || "image/jpeg",
      timestamp: Date.now(),
      intentos: (existentes[0]?.intentos ?? 0) + 1,
      ultimoError: params.ultimoError,
    };

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(registro);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    window.dispatchEvent(new CustomEvent("ocumare:receipt-queue-updated"));
    return registro;
  } catch {
    return null;
  }
}

export async function actualizarIntentoComprobante(
  id: string,
  intentos: number,
  ultimoError?: string
): Promise<void> {
  try {
    const db = await abrirDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const current = getReq.result as ComprobantePendiente | undefined;
        if (current) {
          current.intentos = intentos;
          current.ultimoError = ultimoError;
          current.timestamp = Date.now();
          store.put(current);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    window.dispatchEvent(new CustomEvent("ocumare:receipt-queue-updated"));
  } catch {
    // noop
  }
}

export async function obtenerComprobantesPendientesPorOrden(
  ordenId: string
): Promise<ComprobantePendiente[]> {
  try {
    const db = await abrirDb();
    const list = await new Promise<ComprobantePendiente[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const index = tx.objectStore(STORE_NAME).index("ordenId");
      const req = index.getAll(ordenId);
      req.onsuccess = () => resolve((req.result as ComprobantePendiente[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return list.sort((a, b) => b.timestamp - a.timestamp);
  } catch {
    return [];
  }
}

export async function obtenerTodosComprobantesPendientes(): Promise<ComprobantePendiente[]> {
  try {
    const db = await abrirDb();
    const list = await new Promise<ComprobantePendiente[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as ComprobantePendiente[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return list.sort((a, b) => b.timestamp - a.timestamp);
  } catch {
    return [];
  }
}

export async function eliminarComprobantePendiente(id: string): Promise<void> {
  try {
    const db = await abrirDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    window.dispatchEvent(new CustomEvent("ocumare:receipt-queue-updated"));
  } catch {
    // noop
  }
}
