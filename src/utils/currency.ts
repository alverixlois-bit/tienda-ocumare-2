import Decimal from "decimal.js";

// Configuración de precisión monetaria
Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export type CodigoMoneda =
  | "VES"
  | "EUR"
  | "COP"
  | "BRL"
  | "CLP"
  | "MXN"
  | "ARS"
  | "PEN"
  | "GBP";

export interface MonedaCatalogoItem {
  codigo: CodigoMoneda;
  nombre: string;
  simbolo: string;
  decimales: number;
  locale: string;
  tasaReferencia: number;
}

export const CATALOGO_MONEDAS: MonedaCatalogoItem[] = [
  { codigo: "VES", nombre: "Bolívar Venezolano (BCV)", simbolo: "Bs.", decimales: 2, locale: "es-VE", tasaReferencia: 896.12 },
  { codigo: "EUR", nombre: "Euro", simbolo: "€", decimales: 2, locale: "es-ES", tasaReferencia: 0.92 },
  { codigo: "COP", nombre: "Peso Colombiano", simbolo: "COP $", decimales: 0, locale: "es-CO", tasaReferencia: 4150 },
  { codigo: "BRL", nombre: "Real Brasileño", simbolo: "R$", decimales: 2, locale: "pt-BR", tasaReferencia: 5.8 },
  { codigo: "CLP", nombre: "Peso Chileno", simbolo: "CLP $", decimales: 0, locale: "es-CL", tasaReferencia: 950 },
  { codigo: "MXN", nombre: "Peso Mexicano", simbolo: "MXN $", decimales: 2, locale: "es-MX", tasaReferencia: 20.1 },
  { codigo: "ARS", nombre: "Peso Argentino", simbolo: "ARS $", decimales: 2, locale: "es-AR", tasaReferencia: 1030 },
  { codigo: "PEN", nombre: "Sol Peruano", simbolo: "S/", decimales: 2, locale: "es-PE", tasaReferencia: 3.75 },
  { codigo: "GBP", nombre: "Libra Esterlina", simbolo: "£", decimales: 2, locale: "en-GB", tasaReferencia: 0.79 },
];

export type TasasMonedasMap = Record<string, number>;

export function getMonedaInfo(codigo: string | null | undefined): MonedaCatalogoItem {
  const code = String(codigo || "VES").toUpperCase();
  return CATALOGO_MONEDAS.find((m) => m.codigo === code) || CATALOGO_MONEDAS[0];
}

export function obtenerTasaMoneda(
  codigo: string | null | undefined,
  tasas: TasasMonedasMap | null | undefined,
  tasaBcvFallback: number = 0
): number {
  const code = String(codigo || "VES").toUpperCase();
  const val = tasas?.[code];
  if (typeof val === "number" && Number.isFinite(val) && val > 0) {
    return val;
  }
  if (code === "VES" && tasaBcvFallback > 0) {
    return tasaBcvFallback;
  }
  return getMonedaInfo(code).tasaReferencia;
}

export function convertirDesdeUsd(montoUsd: string | number, tasa: string | number): number {
  try {
    const usd = new Decimal(montoUsd || 0);
    const t = new Decimal(tasa || 0);
    if (usd.isZero() || t.isZero()) return 0;
    return usd.times(t).toNumber();
  } catch {
    return 0;
  }
}

export function formatoMonedaSecundaria(
  montoUsd: string | number,
  codigo: string | null | undefined,
  tasas: TasasMonedasMap | null | undefined,
  tasaBcvFallback: number = 0
): string {
  const info = getMonedaInfo(codigo);
  const tasa = obtenerTasaMoneda(info.codigo, tasas, tasaBcvFallback);
  if (tasa <= 0) return "—";
  const convertido = convertirDesdeUsd(montoUsd, tasa);
  return `${info.simbolo} ${convertido.toLocaleString(info.locale, {
    minimumFractionDigits: info.decimales,
    maximumFractionDigits: info.decimales,
  })}`;
}

/**
 * Convierte un monto en USD a Bolívares usando la tasa BCV proporcionada.
 */
export function convertirUsdaVes(montoUsd: string | number, tasaBcv: string | number): string {
  try {
    const usd = new Decimal(montoUsd || 0);
    const tasa = new Decimal(tasaBcv || 0);
    if (usd.isZero() || tasa.isZero()) return "0.00";
    return usd.times(tasa).toFixed(2);
  } catch {
    return "0.00";
  }
}

/**
 * Calcula el 50% de abono con precisión Decimal.js
 */
export function calcularAbono50(montoUsd: string | number): string {
  try {
    const usd = new Decimal(montoUsd || 0);
    if (usd.isZero()) return "0.00";
    return usd.dividedBy(2).toFixed(2);
  } catch {
    return "0.00";
  }
}

/**
 * Calcula el saldo restante restando el abono al total con Decimal.js
 */
export function calcularSaldoRestante(totalUsd: string | number, abonoUsd: string | number): string {
  try {
    const total = new Decimal(totalUsd || 0);
    const abono = new Decimal(abonoUsd || 0);
    return Decimal.max(0, total.minus(abono)).toFixed(2);
  } catch {
    return "0.00";
  }
}

/**
 * Formatea un monto en dólares para presentación visual ($12.50)
 */
export function formatoUSD(monto: string | number): string {
  try {
    const val = new Decimal(monto || 0);
    return `$${val.toFixed(2)}`;
  } catch {
    return "$0.00";
  }
}

/**
 * Formatea un monto en Bolívares con separadores locales (Bs. 1.250,50)
 */
export function formatoVES(monto: string | number): string {
  try {
    const val = new Decimal(monto || 0);
    const num = val.toNumber();
    return `Bs. ${num.toLocaleString("es-VE", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  } catch {
    return "Bs. 0,00";
  }
}

/**
 * Sanitiza cualquier valor numérico (reemplaza coma por punto y parsea con parseFloat).
 */
export function sanitizarNumero(
  valor: string | number | null | undefined,
  defaultValue: number = 0
): number {
  if (valor === null || valor === undefined || valor === "") {
    return defaultValue;
  }
  const str = valor.toString().trim().replace(/,/g, ".");
  const num = parseFloat(str);
  return isNaN(num) ? defaultValue : num;
}
