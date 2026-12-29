export type StorefrontSectionType =
  | "barra_tasa"
  | "header"
  | "hero"
  | "categorias"
  | "productos"
  | "resenas"
  | "tarjetas_confianza"
  | "footer"
  | "bloque_custom";

export interface StorefrontSchedule {
  enabled: boolean;
  startsAt?: string; // ISO string o datetime-local
  endsAt?: string;   // ISO string o datetime-local
  daysOfWeek?: number[]; // 0 (Dom) - 6 (Sáb)
  timezone?: string; // ej. "America/Caracas"
}

export interface StorefrontMediaItem {
  id: string;
  tipo: "imagen" | "video_mp4" | "embed";
  url: string;
  titulo?: string;
  alt?: string;
  autoplay?: boolean;
  loop?: boolean;
  muted?: boolean;
}

export interface StorefrontSection {
  id: string;
  tipo: StorefrontSectionType;
  titulo: string;
  visible: boolean;
  obligatoria?: boolean;
  orden: number;
  schedule?: StorefrontSchedule;
  // Contenido opcional para bloques custom o banners
  subtitulo?: string;
  ctaTexto?: string;
  ctaHref?: string;
  badgeTexto?: string;
  media?: StorefrontMediaItem | null;
}

export interface StorefrontTrustCard {
  id: string;
  icono: "truck" | "shield" | "clock" | "sparkles" | "heart" | "star" | "package";
  titulo: string;
  subtitulo: string;
  badge?: string;
  visible: boolean;
  schedule?: StorefrontSchedule;
}

export interface StorefrontThemePalette {
  background: string;
  surface: string;
  accent: string;
  text: string;
  border: string;
}

export interface StorefrontAnimationConfig {
  entrada: "none" | "fade" | "slide_up" | "zoom";
  hoverTarjeta: "none" | "lift" | "glow" | "scale";
  duracionMs: number;
  efectosBlur: boolean;
}

export type StorefrontPresetId = "encargo_boutique" | "bodega_express" | "minimal";

export interface StorefrontConfig {
  version: number;
  preset: StorefrontPresetId;
  modoOperativo: "encargo_50" | "pago_completo" | "solo_encargo";
  modoOperativoSchedule?: StorefrontSchedule;
  textos: {
    cintilloEnvios: string;
    cintilloDerecha: string;
    subtituloMarca: string;
    heroBadge: string;
    heroTitulo: string;
    heroTituloResaltado: string;
    heroDescripcion: string;
    heroCta: string;
    heroGarantia: string;
    heroTasaBadge: string;
    footerDescripcion: string;
    footerEnviosTitulo: string;
    footerEnviosLista: string[];
    footerAtencionTitulo: string;
    footerAtencionDescripcion: string;
  };
  layout: {
    columnasDesktop: 3 | 4 | 5;
    columnasMovil: 1 | 2;
    radioBordes: "md" | "xl" | "2xl" | "3xl";
    heroBannerUrl?: string;
    heroVideoUrl?: string;
  };
  colores: {
    claro: StorefrontThemePalette;
    oscuro: StorefrontThemePalette;
  };
  animaciones: StorefrontAnimationConfig;
  secciones: StorefrontSection[];
  tarjetasConfianza: StorefrontTrustCard[];
}

export interface StorefrontHistoryEntry {
  version: number;
  savedAt: string;
  savedBy?: string;
  nota?: string;
  config: StorefrontConfig;
}
