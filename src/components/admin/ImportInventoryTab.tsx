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

const RowSchema = z.object({
  nombre: z.string().trim().min(2, "Nombre obligatorio (mín. 2 caracteres)"),
  precio_usd: z.number().min(0, "Precio USD debe ser >= 0"),
  costo_usd: z.number().min(0, "Costo USD debe ser >= 0"),
  stock: z.number().int().min(0, "Stock entero >= 0"),
  es_oferta: z.boolean(),
  precio_oferta_usd: z.number().nullable(),
});

function parseBoolSiNo(val: unknown, fallback: boolean): boolean {
  if (typeof val === "boolean") return val;
  const s = String(val ?? "").trim().toLowerCase();
  if (["si", "sí", "true", "1", "activo"].includes(s)) return true;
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
        { header: "categoria", key: "categoria", width: 24 },
        { header: "precio_usd", key: "precio_usd", width: 14 },
        { header: "costo_usd", key: "costo_usd", width: 14 },
        { header: "stock", key: "stock", width: 12 },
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

      // Fila guía de ejemplo vacía/editable (sin datos ficticios)
      ws.addRow({
        id: "",
        sku: "COD-001",
        nombre: "Nombre del producto",
        descripcion: "Descripción corta del producto",
        categoria: categorias[0]?.nombre || "",
        precio_usd: 0,
        costo_usd: 0,
        stock: 0,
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
      ];
      categorias.forEach((c) => wsCats.addRow({ nombre: c.nombre, slug: c.slug || "" }));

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

      const headerMap = new Map<string, number>();
      ws.getRow(1).eachCell((cell, colNumber) => {
        const key = cellToString(cell.value).toLowerCase();
        if (key) headerMap.set(key, colNumber);
      });

      if (!headerMap.has("nombre") || !headerMap.has("precio_usd")) {
        showToast(
          "La plantilla debe tener al menos las columnas 'nombre' y 'precio_usd' en la fila 1.",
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
        if (rowNumber === 1) return;
        const nombre = getVal(row, "nombre");
        const sku = getVal(row, "sku");
        const id = getVal(row, "id");

        // Ignorar filas totalmente vacías o la fila de instrucción sin precio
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

        if (esOferta && (precioOfertaUsd === null || !Number.isFinite(precioOfertaUsd) || precioOfertaUsd >= precioUsd)) {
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

        resultados.push({
          filaExcel: rowNumber,
          estado: existe ? "actualizar" : "nuevo",
          item: {
            id: id || undefined,
            sku: sku || undefined,
            nombre: parsed.data.nombre,
            descripcion: getVal(row, "descripcion") || undefined,
            categoria_nombre: getVal(row, "categoria") || undefined,
            precio_usd: parsed.data.precio_usd,
            costo_usd: parsed.data.costo_usd,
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
      showToast(`${resultados.length} filas leídas del archivo Excel`, "info");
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
            Descarga la plantilla oficial, complétala en Excel y valida la vista previa antes de guardar en Supabase.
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

      {/* Selector de archivo y estrategia */}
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
            Columnas soportadas: sku, nombre, categoria, precio_usd, costo_usd, stock, es_oferta, variantes...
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
            La coincidencia se evalúa por <code className="text-slate-300">id</code>,{" "}
            <code className="text-slate-300">sku</code> o <code className="text-slate-300">nombre</code>.
          </p>
        </div>
      </div>

      {/* Vista previa */}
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
                  <th className="p-3">Precio USD</th>
                  <th className="p-3">Costo USD</th>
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
                    <td className="p-3 font-mono text-emerald-300">
                      {p.item ? `$${p.item.precio_usd.toFixed(2)}` : "—"}
                    </td>
                    <td className="p-3 font-mono text-slate-300">
                      {p.item ? `$${(p.item.costo_usd ?? 0).toFixed(2)}` : "—"}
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
