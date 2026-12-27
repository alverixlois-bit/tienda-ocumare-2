"use client";

import React, { createContext, useContext, useState, useEffect } from "react";
import { ProductoRow } from "@/types/database.types";
import { convertirUsdaVes, calcularAbono50, calcularSaldoRestante } from "@/utils/currency";
import Decimal from "decimal.js";

export interface CartItem {
  producto: ProductoRow;
  cantidad: number;
}

export type TipoPagoCart = "abono_50" | "total_100";

interface CartContextType {
  items: CartItem[];
  tasaBcv: number;
  setTasaBcv: (tasa: number) => void;
  monedaSecundaria: string;
  setMonedaSecundaria: (moneda: string) => void;
  tasasMonedas: Record<string, number>;
  setTasasMonedas: (tasas: Record<string, number>) => void;
  tipoPago: TipoPagoCart;
  setTipoPago: (tipo: TipoPagoCart) => void;
  totalItems: number;
  subtotalUSD: number;
  subtotalVES: number;
  abonoUSD: number;
  abonoVES: number;
  saldoPendienteUSD: number;
  saldoPendienteVES: number;
  montoPagarUSD: number;
  montoPagarVES: number;
  agregarProducto: (producto: ProductoRow, cantidad?: number) => void;
  removerProducto: (productoId: string) => void;
  actualizarCantidad: (productoId: string, cantidad: number) => void;
  limpiarCarrito: () => void;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  isCheckoutOpen: boolean;
  setIsCheckoutOpen: (open: boolean) => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [tasaBcv, setTasaBcv] = useState<number>(0);
  const [monedaSecundaria, setMonedaSecundaria] = useState<string>("VES");
  const [tasasMonedas, setTasasMonedas] = useState<Record<string, number>>({});
  const [tipoPago, setTipoPago] = useState<TipoPagoCart>("abono_50");
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);

  // Cargar carrito desde localStorage y tasa BCV oficial en vivo desde Supabase
  useEffect(() => {
    try {
      const savedTasa = localStorage.getItem("ocumare_tasa_bcv");
      if (savedTasa) {
        const parsed = parseFloat(savedTasa);
        if (!isNaN(parsed) && parsed > 0) setTasaBcv(parsed);
      }

      const savedCart = localStorage.getItem("ocumare_cart_items");
      if (savedCart) {
        setItems(JSON.parse(savedCart));
      }
    } catch (e) {
      console.warn("Error leyendo localStorage:", e);
    } finally {
      setIsHydrated(true);
    }

    let activo = true;
    import("@/lib/supabase/client").then(({ createClient }) => {
      const supabase = createClient();
      supabase
        .from("configuracion_tienda")
        .select("tasa_bcv, moneda_secundaria, tasas_monedas")
        .eq("id", 1)
        .maybeSingle()
        .then(({ data }: any) => {
          const val = Number(data?.tasa_bcv);
          if (activo && Number.isFinite(val) && val > 0) {
            setTasaBcv(val);
            try {
              localStorage.setItem("ocumare_tasa_bcv", String(val));
            } catch {}
          }
          if (activo && data?.moneda_secundaria) {
            setMonedaSecundaria(String(data.moneda_secundaria));
          }
          if (activo && data?.tasas_monedas && typeof data.tasas_monedas === "object") {
            setTasasMonedas(data.tasas_monedas);
          }
        });
    });
    return () => {
      activo = false;
    };
  }, []);

  // Guardar carrito en localStorage cuando cambie
  useEffect(() => {
    if (!isHydrated) return;
    try {
      localStorage.setItem("ocumare_cart_items", JSON.stringify(items));
    } catch (e) {
      console.warn("Error guardando carrito:", e);
    }
  }, [items, isHydrated]);

  function agregarProducto(producto: ProductoRow, cantidad = 1) {
    setItems((prev) => {
      const existente = prev.find((item) => item.producto.id === producto.id);
      if (existente) {
        return prev.map((item) =>
          item.producto.id === producto.id
            ? { ...item, cantidad: item.cantidad + cantidad }
            : item
        );
      }
      return [...prev, { producto, cantidad }];
    });
    setIsCartOpen(true);
  }

  function removerProducto(productoId: string) {
    setItems((prev) => prev.filter((item) => item.producto.id !== productoId));
  }

  function actualizarCantidad(productoId: string, cantidad: number) {
    if (cantidad <= 0) {
      removerProducto(productoId);
      return;
    }
    setItems((prev) =>
      prev.map((item) =>
        item.producto.id === productoId ? { ...item, cantidad } : item
      )
    );
  }

  function limpiarCarrito() {
    setItems([]);
  }

  // Cálculos financieros precisos con Decimal.js (incluye precio al mayor automático)
  const totalItems = items.reduce((acc, item) => acc + item.cantidad, 0);

  let subtotalUsdDec = new Decimal(0);
  items.forEach((item) => {
    const prodAny = item.producto as any;
    const minMayor = Number(prodAny.min_cantidad_mayor || 6);
    const precioMayor = Number(prodAny.precio_mayor_usd || 0);
    const aplicaMayor = precioMayor > 0 && item.cantidad >= minMayor;

    const precio = aplicaMayor
      ? precioMayor
      : item.producto.en_oferta && item.producto.precio_oferta
      ? item.producto.precio_oferta
      : item.producto.precio_usd ?? item.producto.precio_base;
    const precioDec = new Decimal(precio || 0);
    subtotalUsdDec = subtotalUsdDec.plus(precioDec.times(item.cantidad));
  });

  const subtotalUSD = subtotalUsdDec.toNumber();
  const subtotalVES = Number(convertirUsdaVes(subtotalUSD, tasaBcv));

  // Metodología de encargo: 50% abono inicial y 50% contra entrega
  const abonoUSD = subtotalUsdDec.dividedBy(2).toNumber();
  const abonoVES = Number(convertirUsdaVes(abonoUSD, tasaBcv));

  const saldoPendienteUSD = subtotalUsdDec.minus(abonoUSD).toNumber();
  const saldoPendienteVES = Number(convertirUsdaVes(saldoPendienteUSD, tasaBcv));

  const montoPagarUSD = tipoPago === "total_100" ? subtotalUSD : abonoUSD;
  const montoPagarVES = tipoPago === "total_100" ? subtotalVES : abonoVES;

  return (
    <CartContext.Provider
      value={{
        items,
        tasaBcv,
        setTasaBcv,
        monedaSecundaria,
        setMonedaSecundaria,
        tasasMonedas,
        setTasasMonedas,
        tipoPago,
        setTipoPago,
        totalItems,
        subtotalUSD,
        subtotalVES,
        abonoUSD,
        abonoVES,
        saldoPendienteUSD,
        saldoPendienteVES,
        montoPagarUSD,
        montoPagarVES,
        agregarProducto,
        removerProducto,
        actualizarCantidad,
        limpiarCarrito,
        isCartOpen,
        setIsCartOpen,
        isCheckoutOpen,
        setIsCheckoutOpen,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error("useCart debe ser usado dentro de un CartProvider");
  }
  return context;
}
