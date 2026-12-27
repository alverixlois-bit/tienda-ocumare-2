"use client";

import React, { useState, useEffect } from "react";
import ExcelJS from "exceljs";
import { z } from "zod";
import {
  FileSpreadsheet,
  Download,
  UploadCloud,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Check,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { listarCategorias, listarProductos } from "@/services/catalog.service";
import {
  importarProductosExcelAction,
  type ExcelImportItem,
} from "@/actions/products";
import type { CategoriaRow, ProductoRow } from "@/types/database.types";

interface ImportInventoryTabProps {
  showToast: (msg: string, type: "success" | "error" | "info") => void;
}

interface ParsedRowPreview {
  filaExcel: number;
  estado: "nuevo" | "actualizar" | "error";
  motivoError?: string;
  item?: ExcelImportItem;
}

const DEFAULT_CATEGORY_NAME = "General / Sin Clasificar";

const RowSchema = z.object({
  nombre: z.string().trim().min(2, "Nombre obligatorio (mín. 2 caracteres)"),
  precio_usd: z.number().min(0, "Precio USD debe ser >= 0"),
  costo_usd: z.number().min(0, "Costo USD debe ser >= 0"),
  stock: z.number().int().min(0, "Stock entero >= 0"),
  es_oferta: z.boolean(),
  precio_oferta_usd: z.number().nullable(),
});

const HEADER_ALIASES: Record<string, string> = {
  id: "id",
  sku: "sku",
  codigo: "sku",
  codigo_sku: "sku",
  nombre: "nombre",
  producto: "nombre",
  titulo: "nombre",
  nombre_producto: "nombre",
  descripcion: "descripcion",
  detalle: "descripcion",
  categoria: "categoria",
  categoria_nombre: "categoria",
  precio_usd: "precio_usd",
  precio: "precio_usd",
  precio_venta: "precio_usd",
  costo_usd: "costo_usd",
  costo: "costo_usd",
  costo_unitario: "costo_usd",
  precio_mayor_usd: "precio_mayor_usd",
  precio_mayor: "precio_mayor_usd",
  min_cantidad_mayor: "min_cantidad_mayor",
  stock_minimo: "stock_minimo",
  stock: "stock",
  cantidad: "stock",
  existencia: "stock",
  unidad_medida: "unidad_medida",
  unidad: "unidad_medida",
  es_oferta: "es_oferta",
  oferta: "es_oferta",
  en_oferta: "es_oferta",
  precio_oferta_usd: "precio_oferta_usd",
  precio_oferta: "precio_oferta_usd",
  tag_promo: "tag_promo",
  tag: "tag_promo",
  variantes: "variantes",
  tallas: "variantes",
  prioridad: "prioridad",
  activo: "activo",
  estado: "activo",
  imagen_url: "imagen_url",
  imagen: "imagen_url",
};

function normalizarHeader(raw: string): string {
  const clean = raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return HEADER_ALIASES[clean] || clean;
}

function esFilaResumen(valoresFila: string[]): boolean {
  const joined = valoresFila.join(" ").trim().toLowerCase();
  if (!joined) return true;
  const primera = (valoresFila.find((v) => v.trim().length > 0) || "").trim().toLowerCase();
  return (
    primera.startsWith("total") ||
    primera.startsWith("subtotal") ||
    primera.startsWith("resumen") ||
    primera.startsWith("inversion") ||
    primera.startsWith("inversión") ||
    primera.startsWith("valor comercial") ||
    primera.startsWith("ganancia") ||
    primera.startsWith("ingresos") ||
    primera.startsWith("egresos") ||
    primera.startsWith("nota:")
  );
}

function parseBoolSiNo(val: unknown, fallback: boolean): boolean {
  if (typeof val === "boolean") return val;
  const s = String(val ?? "").trim().toLowerCase();
  if (["si", "sí", "true", "1", "activo", "yes"].includes(s)) return true;
  if (["no", "false", "0", "inactivo"].includes(s)) return false;
  return fallback;
}

function cellToString(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return "";
  if (typeof val === "object") {
    if ("text" in val && val.text) return String(val.text);
    if ("result" in val && val.result !== undefined) return String(val.result);
    if ("richText" in val && Array.isArray(val.richText)) {
      return val.richText.map((r) => r.text).join("");
    }
  }
  return String(val).trim();
}

export function ImportInventoryTab({ showToast }: ImportInventoryTabProps) {
  const [categorias, setCategorias] = useState<CategoriaRow[]>([]);
  const [productosExistentes, setProductosExistentes] = useState<ProductoRow[]>([]);
  const [estrategia, setEstrategia] = useState<"actualizar" | "sumar_stock" | "omitir">(
    "actualizar"
  );
  const [previews, setPreviews] = useState<ParsedRowPreview[]>([]);
  const [archivoNombre, setArchivoNombre] = useState<string>("");
  const [procesando, setProcesando] = useState(false);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    Promise.all([
      listarCategorias(supabase, { soloActivas: false }),
      listarProductos(supabase, { soloActivos: false }),
    ]).then(([cats, prods]) => {
      setCategorias(cats.data);
      setProductosExistentes(prods.data);
    });
  }, []);

  async function descargarPlantillaExcel() {
    try {
      const wb = new ExcelJS.Workbook();
      wb.creator = "Tienda Ocumare 2";

      const ws = wb.addWorksheet("Productos", {
        views: [{ state: "frozen", ySplit: 1 }],
      });

      const headers = [
        { header: "id", key: "id", width: 16 },
        { header: "sku", key: "sku", width: 16 },
        { header: "nombre", key: "nombre", width: 32 },
        { header: "descripcion", key: "descripcion", width: 36 },
        { header: "categoria", key: "categoria", width: 26 },
        { header: "precio_usd", key: "precio_usd", width: 14 },
        { header: "costo_usd", key: "costo_usd", width: 14 },
        { header: "precio_mayor_usd", key: "precio_mayor_usd", width: 16 },
        { header: "min_cantidad_mayor", key: "min_cantidad_mayor", width: 18 },
        { header: "stock", key: "stock", width: 12 },
        { header: "stock_minimo", key: "stock_minimo", width: 14 },
        { header: "unidad_medida", key: "unidad_medida", width: 16 },
        { header: "es_oferta", key: "es_oferta", width: 12 },
        { header: "precio_oferta_usd", key: "precio_oferta_usd", width: 18 },
        { header: "tag_promo", key: "tag_promo", width: 16 },
        { header: "variantes", key: "variantes", width: 22 },
        { header: "prioridad", key: "prioridad", width: 12 },
        { header: "activo", key: "activo", width: 12 },
        { header: "imagen_url", key: "imagen_url", width: 34 },
      ];

      ws.columns = headers;
      const headerRow = ws.getRow(1);
      headerRow.eachCell((cell) => {
        cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF064E3B" } };
      });
      headerRow.height = 24;

      // Fila 2 de ejemplo neutro no-bloqueante
      ws.addRow({
        id: "",
        sku: "COD-001",
        nombre: "Ejemplo Producto (reemplazar antes de importar)",
        descripcion: "Descripción del producto",
        categoria: DEFAULT_CATEGORY_NAME,
        precio_usd: 10.0,
        costo_usd: 6.0,
        precio_mayor_usd: 8.5,
        min_cantidad_mayor: 6,
        stock: 1,
        stock_minimo: 3,
        unidad_medida: "unidad",
        es_oferta: "NO",
        precio_oferta_usd: "",
        tag_promo: "",
        variantes: "",
        prioridad: 1,
        activo: "SI",
        imagen_url: "",
      });

      const wsCats = wb.addWorksheet("Guia_Categorias");
      wsCats.columns = [
        { header: "Categoria_Nombre", key: "nombre", width: 32 },
        { header: "Slug", key: "slug", width: 28 },
        { header: "Notas_Importacion", key: "nota", width: 52 },
      ];
      wsCats.addRow({
        nombre: DEFAULT_CATEGORY_NAME,
        slug: "general",
        nota: "IMPORTANTE: Reemplaza o elimina la fila 2 de ejemplo en 'Productos' antes de importar. Si dejas 'categoria' vacía, se asignará 'General / Sin Clasificar'.",
      });
      categorias
        .filter((c) => c.nombre !== DEFAULT_CATEGORY_NAME)
        .forEach((c) => wsCats.addRow({ nombre: c.nombre, slug: c.slug || "", nota: "" }));

      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `plantilla-inventario-ocumare.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      showToast("Plantilla Excel descargada", "success");
    } catch (err: any) {
      showToast(err?.message || "No se pudo generar la plantilla", "error");
    }
  }

  async function handleArchivoSeleccionado(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setProcesando(true);
    setArchivoNombre(file.name);
    setPreviews([]);

    try {
      const buffer = await file.arrayBuffer();
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buffer);

      const ws = wb.getWorksheet("Productos") || wb.worksheets[0];
      if (!ws) {
        showToast("El archivo Excel no contiene hojas legibles.", "error");
        return;
      }

      // Detección automática de la fila de encabezados dentro de las primeras 10 filas
      let headerRowNum = -1;
      let headerMap = new Map<string, number>();

      const maxScan = Math.min(10, ws.rowCount);
      for (let r = 1; r <= maxScan; r++) {
        const candidateMap = new Map<string, number>();
        ws.getRow(r).eachCell((cell, colNumber) => {
          const norm = normalizarHeader(cellToString(cell.value));
          if (norm && !candidateMap.has(norm)) {
            candidateMap.set(norm, colNumber);
          }
        });
        if (candidateMap.has("nombre") && candidateMap.has("precio_usd")) {
          headerRowNum = r;
          headerMap = candidateMap;
          break;
        }
      }

      if (headerRowNum === -1) {
        showToast(
          "No se detectaron los encabezados 'nombre' y 'precio_usd' en las primeras 10 filas.",
          "error"
        );
        return;
      }

      const getVal = (row: ExcelJS.Row, colName: string) => {
        const idx = headerMap.get(colName);
        return idx ? cellToString(row.getCell(idx).value) : "";
      };

      const resultados: ParsedRowPreview[] = [];

      ws.eachRow((row, rowNumber) => {
        if (rowNumber <= headerRowNum) return;

        const valoresFila: string[] = [];
        row.eachCell((cell) => valoresFila.push(cellToString(cell.value)));

        // Ignorar filas vacías o filas de totales/resumen al final
        if (esFilaResumen(valoresFila)) return;

        const nombre = getVal(row, "nombre");
        const sku = getVal(row, "sku");
        const id = getVal(row, "id");

        if (!nombre && !sku) return;

        const precioUsd = parseFloat(getVal(row, "precio_usd").replace(",", "."));
        const costoUsd = parseFloat((getVal(row, "costo_usd") || "0").replace(",", ".")) || 0;
        const stock = parseInt(getVal(row, "stock") || "0", 10);
        const esOferta = parseBoolSiNo(getVal(row, "es_oferta"), false);
        const precioOfertaRaw = getVal(row, "precio_oferta_usd").replace(",", ".");
        const precioOfertaUsd = precioOfertaRaw ? parseFloat(precioOfertaRaw) : null;

        const parsed = RowSchema.safeParse({
          nombre,
          precio_usd: Number.isFinite(precioUsd) ? precioUsd : -1,
          costo_usd: Number.isFinite(costoUsd) ? costoUsd : -1,
          stock: Number.isFinite(stock) ? stock : -1,
          es_oferta: esOferta,
          precio_oferta_usd: precioOfertaUsd,
        });

        if (!parsed.success) {
          resultados.push({
            filaExcel: rowNumber,
            estado: "error",
            motivoError: parsed.error.issues.map((iss) => iss.message).join("; "),
          });
          return;
        }

        if (
          esOferta &&
          (precioOfertaUsd === null ||
            !Number.isFinite(precioOfertaUsd) ||
            precioOfertaUsd >= precioUsd)
        ) {
          resultados.push({
            filaExcel: rowNumber,
            estado: "error",
            motivoError: "El precio de oferta debe ser numérico y menor que precio_usd.",
          });
          return;
        }

        const skuNorm = sku.trim().toLowerCase();
        const nomNorm = nombre.trim().toLowerCase();
        const existe = productosExistentes.some(
          (p) =>
            (id && p.id === id) ||
            (skuNorm && String((p as any).sku || "").trim().toLowerCase() === skuNorm) ||
            String(p.nombre || "").trim().toLowerCase() === nomNorm
        );

        const variantesRaw = getVal(row, "variantes");
        const variantes = variantesRaw
          ? variantesRaw.split(",").map((v) => v.trim()).filter(Boolean)
          : [];

        const categoriaNombre = getVal(row, "categoria") || DEFAULT_CATEGORY_NAME;

        resultados.push({
          filaExcel: rowNumber,
          estado: existe ? "actualizar" : "nuevo",
          item: {
            id: id || undefined,
            sku: sku || undefined,
            nombre: parsed.data.nombre,
            descripcion: getVal(row, "descripcion") || undefined,
            categoria_nombre: categoriaNombre,
            precio_usd: parsed.data.precio_usd,
            costo_usd: parsed.data.costo_usd,
            precio_mayor_usd: getVal(row, "precio_mayor_usd")
              ? parseFloat(getVal(row, "precio_mayor_usd").replace(",", ".")) || null
              : null,
            min_cantidad_mayor: parseInt(getVal(row, "min_cantidad_mayor") || "6", 10) || 6,
            stock_minimo: parseInt(getVal(row, "stock_minimo") || "3", 10) || 3,
            stock: parsed.data.stock,
            unidad_medida: getVal(row, "unidad_medida") || "unidad",
            es_oferta: parsed.data.es_oferta,
            precio_oferta_usd: parsed.data.precio_oferta_usd,
            tag_promo: getVal(row, "tag_promo") || undefined,
            variantes,
            prioridad: parseInt(getVal(row, "prioridad") || "1", 10) || 1,
            activo: parseBoolSiNo(getVal(row, "activo"), true),
            imagen_url: getVal(row, "imagen_url") || undefined,
          },
        });
      });

      setPreviews(resultados);
      showToast(
        `${resultados.length} filas leídas (encabezados detectados en fila ${headerRowNum})`,
        "info"
      );
    } catch (err: any) {
      showToast(err?.message || "Error leyendo el archivo .xlsx", "error");
    } finally {
      setProcesando(false);
      e.target.value = "";
    }
  }

  const validos = previews.filter((p) => p.estado !== "error" && p.item);
  const errores = previews.filter((p) => p.estado === "error");
  const nuevosCount = previews.filter((p) => p.estado === "nuevo").length;
  const actualizarCount = previews.filter((p) => p.estado === "actualizar").length;

  async function confirmarImportacion() {
    if (validos.length === 0) return;
    setGuardando(true);
    try {
      const items = validos.map((v) => v.item!);
      const res = await importarProductosExcelAction(items, estrategia);
      if (!res.success) {
        showToast(res.error || "Error al importar inventario", "error");
        return;
      }

      showToast(
        `Importación lista: ${res.creados} creados, ${res.actualizados} actualizados, ${res.omitidos} omitidos.`,
        "success"
      );
      setPreviews([]);
      setArchivoNombre("");

      const supabase = createClient();
      const prods = await listarProductos(supabase, { soloActivos: false });
      setProductosExistentes(prods.data);
    } catch (err: any) {
      showToast(err?.message || "Error inesperado importando", "error");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-[#84CC16]" />
            Cargar Inventario (Excel .xlsx)
          </h3>
          <p className="text-xs text-slate-400">
            Detecta encabezados automáticamente en las primeras 10 filas, normaliza alias de columnas e ignora filas de totales.
          </p>
        </div>

        <button
          type="button"
          onClick={descargarPlantillaExcel}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#064E3B] hover:bg-[#0D6E53] text-[#84CC16] border border-[#0D6E53] text-xs font-bold transition-colors"
        >
          <Download className="w-4 h-4" />
          <span>Descargar Plantilla (.xlsx)</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <label className="lg:col-span-2 flex flex-col items-center justify-center p-6 border-2 border-dashed border-slate-700 hover:border-[#84CC16] rounded-2xl bg-slate-900/60 cursor-pointer transition-colors text-center">
          {procesando ? (
            <RefreshCw className="w-8 h-8 text-[#84CC16] animate-spin mb-2" />
          ) : (
            <UploadCloud className="w-9 h-9 text-[#84CC16] mb-2" />
          )}
          <span className="text-sm font-bold text-white">
            {archivoNombre || "Haz clic para subir tu archivo Excel (.xlsx)"}
          </span>
          <span className="text-xs text-slate-400 mt-1">
            Soporta la plantilla oficial o cualquier reporte Excel exportado de inventario.
          </span>
          <input
            type="file"
            accept=".xlsx"
            disabled={procesando}
            onChange={handleArchivoSeleccionado}
            className="hidden"
          />
        </label>

        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
          <span className="text-xs font-bold text-slate-300 uppercase tracking-wider block">
            Si el producto ya existe (SKU o Nombre)
          </span>
          <select
            value={estrategia}
            onChange={(e) => setEstrategia(e.target.value as any)}
            className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs outline-none focus:border-[#84CC16]"
          >
            <option value="actualizar">Actualizar precio, datos y stock</option>
            <option value="sumar_stock">Sumar stock al inventario actual</option>
            <option value="omitir">Omitir existentes (solo crear nuevos)</option>
          </select>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            Si la columna <code className="text-slate-300">Categoría</code> viene vacía, se asignará{" "}
            <strong className="text-slate-300">{DEFAULT_CATEGORY_NAME}</strong>.
          </p>
        </div>
      </div>

      {previews.length > 0 && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl bg-emerald-950/30 border border-emerald-500/30">
              <span className="text-[11px] text-emerald-300 block">Nuevos</span>
              <span className="text-xl font-black text-emerald-400">{nuevosCount}</span>
            </div>
            <div className="p-3.5 rounded-xl bg-cyan-950/30 border border-cyan-500/30">
              <span className="text-[11px] text-cyan-300 block">Por Actualizar</span>
              <span className="text-xl font-black text-cyan-400">{actualizarCount}</span>
            </div>
            <div className="p-3.5 rounded-xl bg-red-950/30 border border-red-500/30">
              <span className="text-[11px] text-red-300 block">Con Errores</span>
              <span className="text-xl font-black text-red-400">{errores.length}</span>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/70">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950 text-slate-400 uppercase text-[10px]">
                <tr>
                  <th className="p-3">Fila</th>
                  <th className="p-3">Estado</th>
                  <th className="p-3">SKU</th>
                  <th className="p-3">Nombre</th>
                  <th className="p-3">Categoría</th>
                  <th className="p-3">Precio USD</th>
                  <th className="p-3">Stock</th>
                  <th className="p-3">Detalle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {previews.map((p) => (
                  <tr key={p.filaExcel} className="hover:bg-slate-800/40">
                    <td className="p-3 font-mono text-slate-400">{p.filaExcel}</td>
                    <td className="p-3">
                      {p.estado === "nuevo" && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 font-bold">
                          Nuevo
                        </span>
                      )}
                      {p.estado === "actualizar" && (
                        <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 font-bold">
                          Actualizar
                        </span>
                      )}
                      {p.estado === "error" && (
                        <span className="px-2 py-0.5 rounded-full bg-red-500/15 text-red-300 font-bold">
                          Error
                        </span>
                      )}
                    </td>
                    <td className="p-3 font-mono text-slate-300">{p.item?.sku || "—"}</td>
                    <td className="p-3 font-semibold text-white">{p.item?.nombre || "—"}</td>
                    <td className="p-3 text-slate-300">{p.item?.categoria_nombre || "—"}</td>
                    <td className="p-3 font-mono text-emerald-300">
                      {p.item ? `$${p.item.precio_usd.toFixed(2)}` : "—"}
                    </td>
                    <td className="p-3 font-mono">{p.item?.stock ?? "—"}</td>
                    <td className="p-3 text-red-300">
                      {p.motivoError ? (
                        <span className="inline-flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          {p.motivoError}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Válido
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => {
                setPreviews([]);
                setArchivoNombre("");
              }}
              className="px-4 py-2.5 rounded-xl border border-slate-700 text-slate-300 text-xs font-bold"
            >
              Limpiar vista previa
            </button>
            <button
              type="button"
              onClick={confirmarImportacion}
              disabled={guardando || validos.length === 0}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#84CC16] hover:bg-[#65A30D] text-[#14532D] font-black text-xs disabled:opacity-50"
            >
              {guardando ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              <span>
                {guardando
                  ? "Guardando en Supabase..."
                  : `Confirmar e importar ${validos.length} productos`}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
