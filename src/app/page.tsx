"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import {
  ShoppingBag,
  Search,
  Sparkles,
  ShieldCheck,
  Truck,
  MessageCircle,
  Star,
  Package,
  Clock,
  MapPin,
  Heart,
  Home,
  AlertCircle,
  RefreshCw,
  FileText,
} from "lucide-react";
import { useCart } from "@/context/CartContext";
import { createClient } from "@/lib/supabase/client";
import { ProductoRow, CategoriaRow } from "@/types/database.types";
import { formatoUSD, formatoMonedaSecundaria, getMonedaInfo, obtenerTasaMoneda } from "@/utils/currency";
import { listarProductos, listarCategorias } from "@/services/catalog.service";
import { obtenerConfiguracionPublica, DEFAULT_STORE_NAME } from "@/services/config.service";
import { useRealtimeStore } from "@/hooks/useRealtimeStore";
import { ProductCard } from "@/components/catalogo/ProductCard";
import { ProductDetailModal } from "@/components/catalogo/ProductDetailModal";
import { CartDrawer } from "@/components/catalogo/CartDrawer";
import { CheckoutModal } from "@/components/catalogo/CheckoutModal";
import { VideoModal } from "@/components/catalogo/VideoModal";
import { ReviewsSection } from "@/components/catalogo/ReviewsSection";
import { ThemeToggle } from "@/components/catalogo/ThemeToggle";
import { MisPedidosDrawer } from "@/components/pedido/MisPedidosDrawer";
import { obtenerPedidosLocales } from "@/lib/order-history";
import type { StorefrontConfig, StorefrontTrustCard } from "@/types/storefront-config";
import {
  DEFAULT_STOREFRONT_CONFIG,
  normalizarStorefrontConfig,
  evaluarSchedule,
  extraerEmbedVideo,
} from "@/lib/storefront-config";

type NavTab = "catalogo" | "encargos" | "abonar" | "chat";

export default function StorefrontHomePage() {
  const { tasaBcv, setTasaBcv, monedaSecundaria, setMonedaSecundaria, tasasMonedas, setTasasMonedas, totalItems, subtotalUSD, setIsCartOpen } = useCart();
  const [productos, setProductos] = useState<ProductoRow[]>([]);
  const [categorias, setCategorias] = useState<CategoriaRow[]>([]);
  const [nombreTienda, setNombreTienda] = useState<string>(DEFAULT_STORE_NAME);
  const [whatsappTienda, setWhatsappTienda] = useState<string>("");
  const [categoriaActiva, setCategoriaActiva] = useState<string>("todas");
  const [busqueda, setBusqueda] = useState<string>("");
  const [orden, setOrden] = useState<string>("destacados");
  const [loading, setLoading] = useState(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [activeNav, setActiveNav] = useState<NavTab>("catalogo");

  const [productoSeleccionado, setProductoSeleccionado] = useState<ProductoRow | null>(null);
  const [videoModalData, setVideoModalData] = useState<{ url: string; titulo: string } | null>(null);
  const [misPedidosOpen, setMisPedidosOpen] = useState(false);
  const [pedidosLocalesCount, setPedidosLocalesCount] = useState(0);
  const [vistaConfig, setVistaConfig] = useState<StorefrontConfig>(DEFAULT_STOREFRONT_CONFIG);

  useEffect(() => {
    const syncCount = () => setPedidosLocalesCount(obtenerPedidosLocales().length);
    syncCount();
    window.addEventListener("ocumare:pedidos-updated", syncCount);
    return () => window.removeEventListener("ocumare:pedidos-updated", syncCount);
  }, []);

  const cargarProductos = useCallback(async () => {
    const supabase = createClient();
    const { data, error } = await listarProductos(supabase, { soloActivos: true });
    if (error) {
      setErrorCarga(error);
    } else {
      setErrorCarga(null);
      setProductos(data);
    }
  }, []);

  const cargarCategorias = useCallback(async () => {
    const supabase = createClient();
    const { data } = await listarCategorias(supabase, { soloActivas: true });
    setCategorias(data);
  }, []);

  const cargarConfig = useCallback(async () => {
    const supabase = createClient();
    const { data } = await obtenerConfiguracionPublica(supabase);
    if (data) {
      if (data.tasa_bcv > 0) {
        setTasaBcv(data.tasa_bcv);
        try {
          localStorage.setItem("ocumare_tasa_bcv", String(data.tasa_bcv));
        } catch {}
      }
      if (data.moneda_secundaria) setMonedaSecundaria(data.moneda_secundaria);
      if (data.tasas_monedas) setTasasMonedas(data.tasas_monedas);
      if (data.nombre_tienda) setNombreTienda(data.nombre_tienda);
      if (data.vista_catalogo_config) {
        setVistaConfig(normalizarStorefrontConfig(data.vista_catalogo_config));
      }
      const wa = (data.whatsapp_principal || data.telefono_tienda || "").replace(/\D/g, "");
      if (wa) setWhatsappTienda(wa);
    }
  }, [setTasaBcv, setMonedaSecundaria, setTasasMonedas]);

  const cargarDatos = useCallback(async () => {
    setLoading(true);
    setErrorCarga(null);
    await Promise.all([cargarProductos(), cargarCategorias(), cargarConfig()]);
    setLoading(false);
  }, [cargarProductos, cargarCategorias, cargarConfig]);

  useEffect(() => {
    cargarDatos();
  }, [cargarDatos]);

  // Sincronización en tiempo real compartida (Comprador ↔ Admin ↔ App Móvil)
  useRealtimeStore("storefront-realtime-v2", [
    { table: "productos", onChange: () => { cargarProductos(); } },
    { table: "categorias", onChange: () => { cargarCategorias(); } },
    {
      table: "configuracion_tienda",
      onChange: (payload) => {
        const nueva = Number(payload?.new?.tasa_bcv);
        if (Number.isFinite(nueva) && nueva > 0) {
          setTasaBcv(nueva);
          try {
            localStorage.setItem("ocumare_tasa_bcv", String(nueva));
          } catch {}
        }
        if (payload?.new?.nombre_tienda) {
          setNombreTienda(String(payload.new.nombre_tienda));
        }
        if (payload?.new?.moneda_secundaria) {
          setMonedaSecundaria(String(payload.new.moneda_secundaria));
        }
        if (payload?.new?.tasas_monedas && typeof payload.new.tasas_monedas === "object") {
          setTasasMonedas(payload.new.tasas_monedas);
        }
        if (payload?.new?.vista_catalogo_config) {
          setVistaConfig(normalizarStorefrontConfig(payload.new.vista_catalogo_config));
        }
      },
    },
  ]);

  const productosFiltrados = useMemo(() => {
    let res = [...productos];
    if (categoriaActiva !== "todas") {
      res = res.filter(
        (p) => (p.categoria_id || "").toLowerCase() === categoriaActiva.toLowerCase()
      );
    }
    if (busqueda.trim()) {
      const q = busqueda.toLowerCase().trim();
      res = res.filter((p) => {
        const tit = (p.titulo || p.nombre || "").toLowerCase();
        const desc = (p.descripcion || "").toLowerCase();
        return tit.includes(q) || desc.includes(q);
      });
    }
    if (orden === "menor_precio") {
      res.sort(
        (a, b) =>
          Number(a.precio_usd ?? a.precio_base ?? 0) -
          Number(b.precio_usd ?? b.precio_base ?? 0)
      );
    } else if (orden === "mayor_precio") {
      res.sort(
        (a, b) =>
          Number(b.precio_usd ?? b.precio_base ?? 0) -
          Number(a.precio_usd ?? a.precio_base ?? 0)
      );
    } else if (orden === "ofertas") {
      res.sort((a, b) => (b.en_oferta ? 1 : 0) - (a.en_oferta ? 1 : 0));
    }
    return res;
  }, [productos, categoriaActiva, busqueda, orden]);

  const whatsappHref = whatsappTienda
    ? `https://api.whatsapp.com/send?phone=${whatsappTienda}&text=${encodeURIComponent(
        `Hola, quisiera consultar sobre un producto en ${nombreTienda}`
      )}`
    : null;

  function handleNavClick(tab: NavTab) {
    setActiveNav(tab);
    if (tab === "catalogo") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (tab === "encargos") {
      setMisPedidosOpen(true);
    } else if (tab === "abonar") {
      setIsCartOpen(true);
    } else if (tab === "chat" && whatsappHref) {
      window.open(whatsappHref, "_blank", "noopener,noreferrer");
    }
  }

  const gridColsClass =
    vistaConfig.layout.columnasMovil === 1
      ? vistaConfig.layout.columnasDesktop === 5
        ? "grid-cols-1 sm:grid-cols-3 lg:grid-cols-5"
        : vistaConfig.layout.columnasDesktop === 3
        ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
        : "grid-cols-1 sm:grid-cols-3 lg:grid-cols-4"
      : vistaConfig.layout.columnasDesktop === 5
      ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
      : vistaConfig.layout.columnasDesktop === 3
      ? "grid-cols-2 sm:grid-cols-2 lg:grid-cols-3"
      : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4";

  const radiusClass =
    vistaConfig.layout.radioBordes === "md"
      ? "rounded-lg"
      : vistaConfig.layout.radioBordes === "xl"
      ? "rounded-xl"
      : vistaConfig.layout.radioBordes === "3xl"
      ? "rounded-3xl"
      : "rounded-2xl";

  const seccionesActivas = useMemo(
    () =>
      vistaConfig.secciones
        .filter((s) => s.visible && evaluarSchedule(s.schedule).activo)
        .sort((a, b) => a.orden - b.orden),
    [vistaConfig.secciones]
  );

  const tarjetasConfianzaActivas = useMemo(
    () =>
      vistaConfig.tarjetasConfianza.filter(
        (t) => t.visible && evaluarSchedule(t.schedule).activo
      ),
    [vistaConfig.tarjetasConfianza]
  );

  const ICON_MAP: Record<StorefrontTrustCard["icono"], React.ComponentType<{ className?: string }>> = {
    truck: Truck,
    shield: ShieldCheck,
    clock: Clock,
    sparkles: Sparkles,
    heart: Heart,
    star: Star,
    package: Package,
  };

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-[#FAFAF9] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col font-sans transition-colors duration-200">
      {seccionesActivas.map((sec) => {
        if (sec.tipo === "barra_tasa") {
          return (
            <div key={sec.id} className="bg-[#064E3B] text-white border-b border-[#0D6E53]">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-9 flex items-center justify-between gap-3 text-[11px] sm:text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2 h-2 rounded-full bg-[#84CC16] animate-pulse shrink-0" />
                  <span className="truncate">
                    Tasa {getMonedaInfo(monedaSecundaria).codigo}:{" "}
                    <strong className="text-[#84CC16] font-mono">
                      {obtenerTasaMoneda(monedaSecundaria, tasasMonedas, tasaBcv) > 0
                        ? `${getMonedaInfo(monedaSecundaria).simbolo} ${obtenerTasaMoneda(monedaSecundaria, tasasMonedas, tasaBcv).toFixed(2)} / USD`
                        : "Actualizando..."}
                    </strong>
                  </span>
                  <span className="hidden md:inline text-white/40">•</span>
                  <span className="hidden md:inline text-emerald-100/85 truncate">
                    {vistaConfig.textos.cintilloEnvios}
                  </span>
                </div>
                <span className="text-[#84CC16] font-bold whitespace-nowrap shrink-0">
                  {vistaConfig.textos.cintilloDerecha}
                </span>
              </div>
            </div>
          );
        }

        if (sec.tipo === "header") {
          return (
            <header
              key={sec.id}
              className="sticky top-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/90 dark:border-slate-800 shadow-sm transition-colors"
            >
              <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-3 lg:gap-5">
                <Link href="/" className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1 sm:flex-initial">
                  <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-[#064E3B] text-[#84CC16] flex items-center justify-center shadow-sm shrink-0">
                    <ShoppingBag className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="font-display font-extrabold text-xs sm:text-base text-[#064E3B] dark:text-[#84CC16] tracking-tight block leading-tight truncate">
                      {nombreTienda}
                    </span>
                    <span className="text-[9px] sm:text-[10px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider block truncate">
                      {vistaConfig.textos.subtituloMarca}
                    </span>
                  </div>
                </Link>

                <div className="hidden sm:flex flex-1 max-w-md lg:max-w-lg mx-auto">
                  <div className="relative w-full">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={busqueda}
                      onChange={(e) => setBusqueda(e.target.value)}
                      placeholder="Buscar productos, marcas o accesorios..."
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:border-[#064E3B] dark:focus:border-[#84CC16] focus:ring-2 focus:ring-[#064E3B]/15 outline-none transition-all placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-1 sm:gap-2 shrink-0">
                  <ThemeToggle />

                  <button
                    type="button"
                    onClick={() => setMisPedidosOpen(true)}
                    className="relative inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 sm:py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:border-[#064E3B]/40 dark:hover:border-[#84CC16]/50 hover:text-[#064E3B] dark:hover:text-[#84CC16] text-xs font-bold transition-colors shrink-0"
                    title="Mis Pedidos y Chat P2P"
                  >
                    <Package className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">Mis Pedidos</span>
                    {pedidosLocalesCount > 0 && (
                      <span className="min-w-[16px] h-4 px-1 rounded-full bg-[#064E3B] dark:bg-[#84CC16] text-[#84CC16] dark:text-[#14532D] text-[10px] font-black flex items-center justify-center">
                        {pedidosLocalesCount}
                      </span>
                    )}
                  </button>

                  <Link
                    href="/catalogo/pdf"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:border-[#064E3B]/40 dark:hover:border-[#84CC16]/50 hover:text-[#064E3B] dark:hover:text-[#84CC16] text-xs font-bold transition-colors shrink-0"
                    title="Ver Catálogo PDF"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>PDF</span>
                  </Link>

                  <button
                    type="button"
                    onClick={() => setIsCartOpen(true)}
                    className="relative inline-flex items-center gap-1.5 sm:gap-2 py-2 px-2.5 sm:py-2.5 sm:px-4 rounded-xl bg-[#064E3B] hover:bg-[#043E2F] text-white shadow-sm transition-all active:scale-95 shrink-0"
                    aria-label="Abrir carrito"
                  >
                    <ShoppingBag className="w-4 h-4 shrink-0" />
                    {totalItems > 0 && (
                      <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#84CC16] text-[#14532D] text-[10px] font-black flex items-center justify-center shadow-sm">
                        {totalItems}
                      </span>
                    )}
                    <span className="hidden sm:inline font-display font-bold text-xs">
                      {totalItems > 0 ? formatoUSD(subtotalUSD) : "Carrito"}
                    </span>
                  </button>
                </div>
              </div>

              <div className="sm:hidden px-4 pb-3">
                <div className="relative w-full">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                    placeholder="Buscar en el catálogo..."
                    className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:border-[#064E3B] dark:focus:border-[#84CC16] outline-none"
                  />
                </div>
              </div>
            </header>
          );
        }

        if (sec.tipo === "hero") {
          const heroVideo = extraerEmbedVideo(vistaConfig.layout.heroVideoUrl || "");
          return (
            <section key={sec.id} className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-5 sm:pt-7 pb-4">
              <div className={`relative overflow-hidden ${radiusClass} bg-gradient-to-br from-[#064E3B] via-[#043E2F] to-[#022C21] text-white p-5 sm:p-8 lg:p-10 border border-emerald-800/60 shadow-lg`}>
                {vistaConfig.layout.heroBannerUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={vistaConfig.layout.heroBannerUrl}
                    alt="Banner principal"
                    className="absolute inset-0 w-full h-full object-cover opacity-20 pointer-events-none"
                  />
                )}
                <div className="absolute -top-16 -right-16 w-56 h-56 bg-[#84CC16]/10 rounded-full blur-3xl pointer-events-none" />
                <div className="absolute -bottom-16 -left-16 w-48 h-48 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

                <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
                  <div className="flex-1 min-w-0 space-y-3 sm:space-y-4">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold text-[#84CC16]">
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span>{vistaConfig.textos.heroBadge}</span>
                    </div>

                    <h1 className="font-display font-extrabold text-2xl sm:text-3xl lg:text-4xl text-white leading-tight tracking-tight">
                      {vistaConfig.textos.heroTitulo}{" "}
                      <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#84CC16] to-lime-300">
                        {vistaConfig.textos.heroTituloResaltado}
                      </span>
                    </h1>

                    <p className="text-emerald-100/85 text-sm sm:text-base max-w-xl leading-relaxed">
                      {vistaConfig.textos.heroDescripcion}
                    </p>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => setIsCartOpen(true)}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#84CC16] hover:bg-[#65A30D] text-[#14532D] font-display font-black text-xs sm:text-sm shadow-md transition-all active:scale-95"
                      >
                        <ShoppingBag className="w-4 h-4" />
                        <span>{vistaConfig.textos.heroCta}</span>
                      </button>

                      <span className="inline-flex items-center gap-1.5 text-xs text-emerald-100/80">
                        <ShieldCheck className="w-4 h-4 text-[#84CC16] shrink-0" />
                        <span>{vistaConfig.textos.heroGarantia}</span>
                      </span>
                    </div>

                    {heroVideo.tipo === "video_mp4" && (
                      <video
                        src={heroVideo.src}
                        controls
                        muted
                        playsInline
                        className="mt-3 w-full max-w-md rounded-xl border border-white/15 shadow-lg"
                      />
                    )}
                    {heroVideo.tipo === "embed" && (
                      <div className="mt-3 w-full max-w-md aspect-video rounded-xl overflow-hidden border border-white/15 shadow-lg">
                        <iframe
                          src={heroVideo.src}
                          title="Video promocional"
                          className="w-full h-full"
                          allowFullScreen
                        />
                      </div>
                    )}
                  </div>

                  <div className="w-full md:w-auto md:min-w-[210px] shrink-0 bg-black/25 backdrop-blur-md border border-white/15 rounded-2xl p-4 sm:p-5 flex md:flex-col items-center justify-between md:justify-center text-left md:text-center gap-3">
                    <div>
                      <span className="text-[10px] text-emerald-300 font-bold uppercase tracking-widest block">
                        {monedaSecundaria === "VES" ? "Tasa Oficial BCV" : `Tasa ${getMonedaInfo(monedaSecundaria).nombre}`}
                      </span>
                      <span className="font-display font-black text-[#84CC16] text-2xl sm:text-3xl leading-none block mt-1">
                        {obtenerTasaMoneda(monedaSecundaria, tasasMonedas, tasaBcv) > 0
                          ? obtenerTasaMoneda(monedaSecundaria, tasasMonedas, tasaBcv).toFixed(2)
                          : "—"}
                      </span>
                      <span className="text-[11px] text-white/65 font-mono block mt-1">
                        {getMonedaInfo(monedaSecundaria).simbolo} / USD
                      </span>
                    </div>

                    <div className="px-3 py-1.5 rounded-xl bg-[#84CC16]/15 border border-[#84CC16]/30 shrink-0">
                      <span className="text-[11px] font-bold text-[#84CC16] whitespace-nowrap">
                        {vistaConfig.textos.heroTasaBadge}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          );
        }

        if (sec.tipo === "categorias") {
          return (
            <section key={sec.id} className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pb-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => setCategoriaActiva("todas")}
                    className={`shrink-0 py-2 px-4 rounded-full text-xs font-display font-bold transition-all ${
                      categoriaActiva === "todas"
                        ? "bg-[#064E3B] text-[#84CC16] shadow-sm"
                        : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-[#064E3B]/30 dark:hover:border-[#84CC16]/40"
                    }`}
                  >
                    Todo
                  </button>

                  {categorias.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setCategoriaActiva(c.id)}
                      className={`shrink-0 py-2 px-4 rounded-full text-xs font-display font-bold transition-all ${
                        categoriaActiva === c.id
                          ? "bg-[#064E3B] text-[#84CC16] shadow-sm"
                          : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-[#064E3B]/30 dark:hover:border-[#84CC16]/40"
                      }`}
                    >
                      {c.nombre}
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {loading ? "Cargando..." : `${productosFiltrados.length} productos`}
                  </span>
                  <select
                    value={orden}
                    onChange={(e) => setOrden(e.target.value)}
                    className="py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold outline-none focus:border-[#064E3B] dark:focus:border-[#84CC16] text-slate-700 dark:text-slate-200"
                    aria-label="Ordenar productos"
                  >
                    <option value="destacados">Recomendados</option>
                    <option value="menor_precio">Menor precio</option>
                    <option value="mayor_precio">Mayor precio</option>
                    <option value="ofertas">Ofertas</option>
                  </select>
                </div>
              </div>
            </section>
          );
        }

        if (sec.tipo === "productos") {
          return (
            <main key={sec.id} id="productos" className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-4 flex-1">
              {errorCarga && (
                <div className="mb-6 p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-sm">
                    <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">No se pudo cargar el catálogo en este momento</p>
                      <p className="text-xs text-red-700/80 mt-0.5">{errorCarga}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={cargarDatos}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Reintentar
                  </button>
                </div>
              )}

              {loading ? (
                <div className={`grid ${gridColsClass} gap-3 sm:gap-5`}>
                  {[1, 2, 3, 4].map((n) => (
                    <div
                      key={n}
                      className={`${radiusClass} bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden animate-pulse`}
                    >
                      <div className="aspect-square bg-slate-200 dark:bg-slate-800" />
                      <div className="p-4 space-y-2.5">
                        <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-3/4" />
                        <div className="h-3 bg-slate-200 dark:bg-slate-800 rounded w-1/2" />
                        <div className="h-9 bg-slate-200 dark:bg-slate-800 rounded-xl mt-3" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : productosFiltrados.length === 0 ? (
                <div className={`text-center py-14 bg-white dark:bg-slate-900 ${radiusClass} border border-slate-200 dark:border-slate-800 px-6 space-y-3`}>
                  <ShoppingBag className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" />
                  <h2 className="font-display font-bold text-slate-800 dark:text-slate-100 text-base">
                    No se encontraron productos
                  </h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    {busqueda || categoriaActiva !== "todas"
                      ? "Prueba con otra búsqueda, cambia de categoría o revisa tus pedidos guardados."
                      : "Aún no hay artículos activos publicados en la tienda."}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                    {(busqueda || categoriaActiva !== "todas") && (
                      <button
                        type="button"
                        onClick={() => {
                          setBusqueda("");
                          setCategoriaActiva("todas");
                        }}
                        className="px-5 py-2.5 rounded-xl bg-[#064E3B] text-[#84CC16] text-xs font-bold"
                      >
                        Ver todo el catálogo
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setMisPedidosOpen(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold hover:border-[#064E3B] dark:hover:border-[#84CC16]"
                    >
                      <Package className="w-3.5 h-3.5" />
                      <span>Mis Pedidos / Buscar Orden</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className={`grid ${gridColsClass} gap-3 sm:gap-5 items-stretch`}>
                  {productosFiltrados.map((prod) => (
                    <ProductCard
                      key={prod.id}
                      producto={prod}
                      tasaBcv={tasaBcv}
                      monedaSecundaria={monedaSecundaria}
                      tasasMonedas={tasasMonedas}
                      onSelectProducto={(p) => setProductoSeleccionado(p)}
                      onOpenVideo={(url, tit) => setVideoModalData({ url, titulo: tit })}
                    />
                  ))}
                </div>
              )}
            </main>
          );
        }

        if (sec.tipo === "bloque_custom") {
          return (
            <section key={sec.id} className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-3">
              <div className={`${radiusClass} bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
                <div className="space-y-1.5">
                  {sec.badgeTexto && (
                    <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#064E3B] text-[#84CC16] text-[10px] font-black uppercase tracking-wider">
                      {sec.badgeTexto}
                    </span>
                  )}
                  <h2 className="font-display font-extrabold text-base sm:text-lg text-slate-900 dark:text-white">
                    {sec.titulo}
                  </h2>
                  {sec.subtitulo && (
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                      {sec.subtitulo}
                    </p>
                  )}
                </div>
                {sec.ctaTexto && sec.ctaHref && (
                  <a
                    href={sec.ctaHref}
                    className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-[#84CC16] hover:bg-[#65A30D] text-[#14532D] font-bold text-xs shrink-0"
                  >
                    {sec.ctaTexto}
                  </a>
                )}
              </div>
            </section>
          );
        }

        if (sec.tipo === "resenas" && !loading) {
          return (
            <div key={sec.id} className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pb-4">
              <ReviewsSection />
            </div>
          );
        }

        if (sec.tipo === "tarjetas_confianza" && !loading && tarjetasConfianzaActivas.length > 0) {
          return (
            <section
              key={sec.id}
              className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-4 pb-20 sm:pb-14 grid grid-cols-1 sm:grid-cols-3 gap-4"
            >
              {tarjetasConfianzaActivas.map((item) => {
                const IconComp = ICON_MAP[item.icono] || ShieldCheck;
                return (
                  <div
                    key={item.id}
                    className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 ${radiusClass} p-5 flex items-center gap-4 shadow-sm`}
                  >
                    <div className="w-11 h-11 rounded-xl bg-[#064E3B]/10 dark:bg-[#84CC16]/15 text-[#064E3B] dark:text-[#84CC16] flex items-center justify-center shrink-0">
                      <IconComp className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-sm font-bold text-slate-900 dark:text-slate-100 block">
                        {item.titulo}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {item.subtitulo}
                      </span>
                    </div>
                  </div>
                );
              })}
            </section>
          );
        }

        if (sec.tipo === "footer") {
          return (
            <footer key={sec.id} className="bg-[#064E3B] text-white border-t border-[#0D6E53] pb-20 sm:pb-0 mt-auto">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 grid grid-cols-1 sm:grid-cols-3 gap-8 text-sm">
                <div className="space-y-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-[#84CC16] text-[#14532D] flex items-center justify-center font-black">
                      <ShoppingBag className="w-4 h-4" />
                    </div>
                    <span className="font-display font-extrabold text-base text-white">
                      {nombreTienda}
                    </span>
                  </div>
                  <p className="text-emerald-100/75 leading-relaxed text-xs sm:text-sm">
                    {vistaConfig.textos.footerDescripcion}
                  </p>
                </div>

                <div className="space-y-2">
                  <span className="font-display font-bold text-white text-sm block">
                    {vistaConfig.textos.footerEnviosTitulo}
                  </span>
                  <ul className="space-y-1.5 text-emerald-100/80 text-xs sm:text-sm">
                    {vistaConfig.textos.footerEnviosLista.map((linea, idx) => (
                      <li key={idx}>· {linea}</li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-3">
                  <span className="font-display font-bold text-white text-sm block">
                    {vistaConfig.textos.footerAtencionTitulo}
                  </span>
                  <p className="text-emerald-100/75 text-xs sm:text-sm leading-relaxed">
                    {vistaConfig.textos.footerAtencionDescripcion}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {whatsappHref && (
                      <a
                        href={whatsappHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#25D366] hover:bg-[#20BD5A] text-slate-950 font-bold text-xs transition-colors"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>WhatsApp</span>
                      </a>
                    )}
                    <Link
                      href="/pedido/buscar"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs transition-colors"
                    >
                      <Package className="w-3.5 h-3.5" />
                      <span>Rastrear pedido</span>
                    </Link>
                  </div>
                </div>
              </div>
              <div className="border-t border-[#0D6E53] py-4 text-center text-xs text-emerald-200/60">
                © {new Date().getFullYear()} {nombreTienda}. Todos los derechos reservados.
              </div>
            </footer>
          );
        }

        return null;
      })}

      {/* Modales y Drawers */}
      <ProductDetailModal
        producto={productoSeleccionado}
        isOpen={Boolean(productoSeleccionado)}
        onClose={() => setProductoSeleccionado(null)}
        onAddToCart={() => {}}
        tasaBcv={tasaBcv}
      />
      <CartDrawer />
      <CheckoutModal />
      <MisPedidosDrawer isOpen={misPedidosOpen} onClose={() => setMisPedidosOpen(false)} />
      {videoModalData && (
        <VideoModal
          videoUrl={videoModalData.url}
          titulo={videoModalData.titulo}
          isOpen={Boolean(videoModalData)}
          onClose={() => setVideoModalData(null)}
        />
      )}

      {/* Barra de Navegación Inferior Móvil */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-50 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 shadow-2xl sm:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
      >
        <div className="grid grid-cols-4 h-16">
          <button
            type="button"
            onClick={() => handleNavClick("catalogo")}
            className={`flex flex-col items-center justify-center gap-0.5 ${
              activeNav === "catalogo" ? "text-[#064E3B] dark:text-[#84CC16]" : "text-slate-400"
            }`}
          >
            <Home className="w-5 h-5" />
            <span className="text-[10px] font-bold">Catálogo</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavClick("encargos")}
            className={`flex flex-col items-center justify-center gap-0.5 relative ${
              activeNav === "encargos" ? "text-[#064E3B] dark:text-[#84CC16]" : "text-slate-400"
            }`}
          >
            <Package className="w-5 h-5" />
            <span className="text-[10px] font-bold">Mis Pedidos</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavClick("abonar")}
            className="flex flex-col items-center justify-center gap-0.5 relative"
          >
            <div className="w-11 h-11 rounded-2xl bg-[#064E3B] text-[#84CC16] flex items-center justify-center shadow-lg -mt-4 relative">
              <ShoppingBag className="w-5 h-5" />
              {totalItems > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#84CC16] text-[#14532D] text-[9px] font-black flex items-center justify-center">
                  {totalItems}
                </span>
              )}
            </div>
            <span className="text-[10px] font-bold text-[#064E3B] dark:text-[#84CC16]">Carrito</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavClick("chat")}
            disabled={!whatsappHref}
            className={`flex flex-col items-center justify-center gap-0.5 disabled:opacity-40 ${
              activeNav === "chat" ? "text-[#064E3B] dark:text-[#84CC16]" : "text-slate-400"
            }`}
          >
            <MessageCircle className="w-5 h-5" />
            <span className="text-[10px] font-bold">Ayuda</span>
          </button>
        </div>
      </nav>

      {/* Botón WhatsApp flotante en Desktop */}
      {whatsappHref && (
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className="hidden sm:flex fixed bottom-6 right-6 z-40 bg-[#25D366] hover:bg-[#20BD5A] text-slate-950 p-3.5 rounded-full shadow-xl hover:scale-105 active:scale-95 transition-all items-center gap-2 group"
          title="Contactar por WhatsApp"
        >
          <MessageCircle className="w-5 h-5" />
          <span className="max-w-0 overflow-hidden group-hover:max-w-xs transition-all duration-300 whitespace-nowrap font-bold text-xs pr-1">
            ¿Dudas? Escríbenos
          </span>
        </a>
      )}
    </div>
  );
}
