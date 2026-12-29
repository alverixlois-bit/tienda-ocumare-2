import type {
  StorefrontConfig,
  StorefrontPresetId,
  StorefrontSchedule,
  StorefrontSection,
} from "@/types/storefront-config";

export const DEFAULT_STOREFRONT_CONFIG: StorefrontConfig = {
  version: 1,
  preset: "encargo_boutique",
  modoOperativo: "encargo_50",
  textos: {
    cintilloEnvios: "Envíos nacionales por Zoom · MRW · Tealca y Entrega Personal",
    cintilloDerecha: "Reserva con 50%",
    subtituloMarca: "Ocumare · Valles del Tuy",
    heroBadge: "Colección bajo pedido · Zoom · Tealca · MRW",
    heroTitulo: "Importación",
    heroTituloResaltado: "Por Encargo",
    heroDescripcion:
      "Abona solo el 50% hoy para reservar tu producto y liquida el resto cuando llegue tu pedido. Precios actualizados automáticamente a tasa oficial BCV.",
    heroCta: "Ver Carrito",
    heroGarantia: "Entrega protegida con PIN secreto",
    heroTasaBadge: "50% Abono Inicial",
    footerDescripcion:
      "Tienda online especializada en compras por encargo con abono inicial del 50% y tasa oficial BCV en tiempo real.",
    footerEnviosTitulo: "Envíos y Entregas",
    footerEnviosLista: [
      "Envíos nacionales por Zoom, MRW y Tealca",
      "Entregas personales coordinadas en Ocumare",
      "Seguimiento de pedido con código único",
    ],
    footerAtencionTitulo: "Atención al Cliente",
    footerAtencionDescripcion:
      "¿Tienes dudas sobre disponibilidad, tallas o envíos? Consulta directamente con nuestro equipo.",
  },
  layout: {
    columnasDesktop: 4,
    columnasMovil: 2,
    radioBordes: "2xl",
    heroBannerUrl: "",
    heroVideoUrl: "",
  },
  colores: {
    claro: {
      background: "#FAFAF9",
      surface: "#FFFFFF",
      accent: "#064E3B",
      text: "#0F172A",
      border: "#E2E8F0",
    },
    oscuro: {
      background: "#0B1120",
      surface: "#0F172A",
      accent: "#84CC16",
      text: "#F1F5F9",
      border: "#1E293B",
    },
  },
  animaciones: {
    entrada: "fade",
    hoverTarjeta: "lift",
    duracionMs: 250,
    efectosBlur: true,
  },
  secciones: [
    { id: "sec-barra-tasa", tipo: "barra_tasa", titulo: "Barra de Tasa BCV", visible: true, obligatoria: false, orden: 1 },
    { id: "sec-header", tipo: "header", titulo: "Encabezado y Buscador", visible: true, obligatoria: true, orden: 2 },
    { id: "sec-hero", tipo: "hero", titulo: "Banner Principal (Hero)", visible: true, obligatoria: false, orden: 3 },
    { id: "sec-categorias", tipo: "categorias", titulo: "Filtros y Categorías", visible: true, obligatoria: false, orden: 4 },
    { id: "sec-productos", tipo: "productos", titulo: "Catálogo de Productos", visible: true, obligatoria: true, orden: 5 },
    { id: "sec-resenas", tipo: "resenas", titulo: "Opiniones Verificadas", visible: true, obligatoria: false, orden: 6 },
    { id: "sec-confianza", tipo: "tarjetas_confianza", titulo: "Tarjetas de Confianza", visible: true, obligatoria: false, orden: 7 },
    { id: "sec-footer", tipo: "footer", titulo: "Pie de Página (Footer)", visible: true, obligatoria: true, orden: 8 },
  ],
  tarjetasConfianza: [
    {
      id: "trust-1",
      icono: "truck",
      titulo: "Zoom · MRW · Tealca",
      subtitulo: "Envíos asegurados a todo el país",
      visible: true,
    },
    {
      id: "trust-2",
      icono: "shield",
      titulo: "PIN Secreto de Entrega",
      subtitulo: "Validación segura en retiro personal",
      visible: true,
    },
    {
      id: "trust-3",
      icono: "clock",
      titulo: "Abono del 50%",
      subtitulo: "Reserva hoy y paga el saldo al recibir",
      visible: true,
    },
  ],
};

export const STOREFRONT_PRESETS: Record<
  StorefrontPresetId,
  { nombre: string; descripcion: string; config: StorefrontConfig }
> = {
  encargo_boutique: {
    nombre: "Encargo / Boutique",
    descripcion: "Diseño editorial esmeralda & lima con foco en abono 50% y confianza.",
    config: DEFAULT_STOREFRONT_CONFIG,
  },
  bodega_express: {
    nombre: "Bodega Express",
    descripcion: "Catálogo ágil en 5 columnas, ofertas destacadas y entrega rápida.",
    config: {
      ...DEFAULT_STOREFRONT_CONFIG,
      preset: "bodega_express",
      modoOperativo: "pago_completo",
      textos: {
        ...DEFAULT_STOREFRONT_CONFIG.textos,
        cintilloDerecha: "Despacho Hoy",
        heroBadge: "Stock Inmediato · Ocumare y Valles del Tuy",
        heroTitulo: "Bodega",
        heroTituloResaltado: "Express",
        heroDescripcion:
          "Productos seleccionados con entrega el mismo día y precios actualizados al instante.",
        heroTasaBadge: "Entrega Rápida",
      },
      layout: {
        ...DEFAULT_STOREFRONT_CONFIG.layout,
        columnasDesktop: 5,
        columnasMovil: 2,
        radioBordes: "xl",
      },
    },
  },
  minimal: {
    nombre: "Minimal",
    descripcion: "Enfoque limpio directo al catálogo con animaciones sutiles.",
    config: {
      ...DEFAULT_STOREFRONT_CONFIG,
      preset: "minimal",
      textos: {
        ...DEFAULT_STOREFRONT_CONFIG.textos,
        heroBadge: "Catálogo Oficial",
        heroTitulo: "Colección",
        heroTituloResaltado: "Seleccionada",
        heroDescripcion: "Explora nuestros artículos disponibles con atención directa.",
      },
      layout: {
        ...DEFAULT_STOREFRONT_CONFIG.layout,
        columnasDesktop: 3,
        columnasMovil: 2,
        radioBordes: "md",
      },
      animaciones: {
        entrada: "none",
        hoverTarjeta: "none",
        duracionMs: 150,
        efectosBlur: false,
      },
    },
  },
};

export function sanitizarUrlMedia(raw?: string | null): string {
  const val = String(raw || "").trim();
  if (!val) return "";
  if (val.startsWith("/")) return val;
  try {
    const parsed = new URL(val);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return "";
  } catch {
    return "";
  }
}

export function extraerEmbedVideo(rawUrl: string): {
  tipo: "video_mp4" | "embed" | "none";
  src: string;
} {
  const clean = sanitizarUrlMedia(rawUrl);
  if (!clean) return { tipo: "none", src: "" };
  if (/\.(mp4|webm|ogg)(\?.*)?$/i.test(clean)) {
    return { tipo: "video_mp4", src: clean };
  }
  try {
    const u = new URL(clean);
    if (u.hostname.includes("youtube.com") || u.hostname.includes("youtu.be")) {
      const id =
        u.hostname.includes("youtu.be")
          ? u.pathname.replace("/", "")
          : u.searchParams.get("v") || u.pathname.split("/").pop() || "";
      if (id) return { tipo: "embed", src: `https://www.youtube.com/embed/${id}` };
    }
    if (u.hostname.includes("vimeo.com")) {
      const id = u.pathname.split("/").filter(Boolean).pop();
      if (id) return { tipo: "embed", src: `https://player.vimeo.com/video/${id}` };
    }
  } catch {
    return { tipo: "none", src: "" };
  }
  return { tipo: "video_mp4", src: clean };
}

export function evaluarSchedule(
  schedule?: StorefrontSchedule | null,
  now: Date = new Date()
): {
  activo: boolean;
  estado: "siempre" | "programado" | "activo_ahora" | "vencido";
} {
  if (!schedule || !schedule.enabled) {
    return { activo: true, estado: "siempre" };
  }

  try {
    const tz = schedule.timezone || "America/Caracas";
    const localNowStr = now.toLocaleString("en-US", { timeZone: tz });
    const localNow = new Date(localNowStr);
    const nowMs = now.getTime();

    if (schedule.startsAt) {
      const startMs = new Date(schedule.startsAt).getTime();
      if (!Number.isNaN(startMs) && nowMs < startMs) {
        return { activo: false, estado: "programado" };
      }
    }

    if (schedule.endsAt) {
      const endMs = new Date(schedule.endsAt).getTime();
      if (!Number.isNaN(endMs) && nowMs > endMs) {
        return { activo: false, estado: "vencido" };
      }
    }

    if (Array.isArray(schedule.daysOfWeek) && schedule.daysOfWeek.length > 0) {
      const day = localNow.getDay();
      if (!schedule.daysOfWeek.includes(day)) {
        return { activo: false, estado: "programado" };
      }
    }

    return { activo: true, estado: "activo_ahora" };
  } catch {
    return { activo: true, estado: "siempre" };
  }
}

export function normalizarStorefrontConfig(raw: unknown): StorefrontConfig {
  if (!raw || typeof raw !== "object") {
    return DEFAULT_STOREFRONT_CONFIG;
  }
  const obj = raw as Partial<StorefrontConfig>;

  const seccionesMap = new Map<string, StorefrontSection>();
  const baseSecciones = DEFAULT_STOREFRONT_CONFIG.secciones;
  const inputSecciones = Array.isArray(obj.secciones) && obj.secciones.length > 0
    ? obj.secciones
    : baseSecciones;

  inputSecciones.forEach((s, idx) => {
    if (!s || !s.id || !s.tipo) return;
    seccionesMap.set(s.id, {
      ...s,
      orden: typeof s.orden === "number" ? s.orden : idx + 1,
      visible: s.visible !== false,
      media: s.media
        ? {
            ...s.media,
            url: sanitizarUrlMedia(s.media.url),
          }
        : null,
      ctaHref: s.ctaHref ? sanitizarUrlMedia(s.ctaHref) : "",
    });
  });

  // Asegurar que las secciones obligatorias siempre existan
  for (const reqSec of baseSecciones.filter((b) => b.obligatoria)) {
    const exists = Array.from(seccionesMap.values()).some((s) => s.tipo === reqSec.tipo);
    if (!exists) {
      seccionesMap.set(reqSec.id, reqSec);
    }
  }

  const seccionesOrdenadas = Array.from(seccionesMap.values()).sort(
    (a, b) => a.orden - b.orden
  );

  return {
    version: typeof obj.version === "number" ? obj.version : 1,
    preset: obj.preset || "encargo_boutique",
    modoOperativo: obj.modoOperativo || "encargo_50",
    modoOperativoSchedule: obj.modoOperativoSchedule,
    textos: {
      ...DEFAULT_STOREFRONT_CONFIG.textos,
      ...(obj.textos || {}),
      footerEnviosLista:
        Array.isArray(obj.textos?.footerEnviosLista) && obj.textos.footerEnviosLista.length > 0
          ? obj.textos.footerEnviosLista
          : DEFAULT_STOREFRONT_CONFIG.textos.footerEnviosLista,
    },
    layout: {
      ...DEFAULT_STOREFRONT_CONFIG.layout,
      ...(obj.layout || {}),
      heroBannerUrl: sanitizarUrlMedia(obj.layout?.heroBannerUrl),
      heroVideoUrl: sanitizarUrlMedia(obj.layout?.heroVideoUrl),
    },
    colores: {
      claro: {
        ...DEFAULT_STOREFRONT_CONFIG.colores.claro,
        ...(obj.colores?.claro || {}),
      },
      oscuro: {
        ...DEFAULT_STOREFRONT_CONFIG.colores.oscuro,
        ...(obj.colores?.oscuro || {}),
      },
    },
    animaciones: {
      ...DEFAULT_STOREFRONT_CONFIG.animaciones,
      ...(obj.animaciones || {}),
    },
    secciones: seccionesOrdenadas,
    tarjetasConfianza:
      Array.isArray(obj.tarjetasConfianza) && obj.tarjetasConfianza.length > 0
        ? obj.tarjetasConfianza
        : DEFAULT_STOREFRONT_CONFIG.tarjetasConfianza,
  };
}
