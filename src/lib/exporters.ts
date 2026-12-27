/**
 * Utilidades de exportación real en cliente para Excel (.xlsx), PDF (.pdf) y Word (.docx).
 * En Excel (.xlsx), agrupa los registros por mes en pestañas separadas (máx. 31 caracteres)
 * más una hoja inicial "Resumen" con totales acumulados.
 */
import ExcelJS from "exceljs";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  Document,
  Packer,
  Paragraph,
  Table,
  TableRow,
  TableCell,
  TextRun,
  WidthType,
  HeadingLevel,
  AlignmentType,
} from "docx";

export interface ExportColumn {
  header: string;
  key: string;
  width?: number;
}

export interface ExportPayload {
  fileName: string;
  title: string;
  subtitle?: string;
  columns: ExportColumn[];
  rows: Record<string, any>[];
  summaryLines?: string[];
  monthly?: {
    sheetPrefix: string;
    dateKey: string;
  };
}

const MESES_ES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function sanitizeSheetName(raw: string, usedNames: Set<string>): string {
  const cleaned = raw.replace(/[\\/*?:[\]]/g, " ").replace(/\s+/g, " ").trim() || "Hoja";
  let candidate = cleaned.slice(0, 31);
  let idx = 2;
  while (usedNames.has(candidate)) {
    const suffix = ` ${idx}`;
    candidate = `${cleaned.slice(0, 31 - suffix.length)}${suffix}`;
    idx++;
  }
  usedNames.add(candidate);
  return candidate;
}

function obtenerClaveMes(rawDate: unknown): { sortKey: string; label: string } {
  if (!rawDate) return { sortKey: "0000-00", label: "Sin Fecha" };
  const d = new Date(String(rawDate));
  if (Number.isNaN(d.getTime())) return { sortKey: "0000-00", label: "Sin Fecha" };
  const year = d.getFullYear();
  const monthIdx = d.getMonth();
  const sortKey = `${year}-${String(monthIdx + 1).padStart(2, "0")}`;
  return { sortKey, label: `${MESES_ES[monthIdx]} ${year}` };
}

function llenarHojaTabular(
  ws: ExcelJS.Worksheet,
  title: string,
  subtitle: string,
  columns: ExportColumn[],
  rows: Record<string, any>[],
  summaryLines?: string[]
) {
  const colCount = Math.max(columns.length, 1);

  ws.mergeCells(1, 1, 1, colCount);
  const titleCell = ws.getCell(1, 1);
  titleCell.value = title;
  titleCell.font = { bold: true, size: 14, color: { argb: "FFFFFFFF" } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF064E3B" } };
  titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(1).height = 28;

  ws.mergeCells(2, 1, 2, colCount);
  const subCell = ws.getCell(2, 1);
  subCell.value = subtitle;
  subCell.font = { italic: true, size: 10, color: { argb: "FF334155" } };
  ws.getRow(2).height = 20;

  const headerRow = ws.getRow(4);
  columns.forEach((col, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = col.header;
    cell.font = { bold: true, size: 11, color: { argb: "FF14532D" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD9F99D" } };
    cell.alignment = { vertical: "middle", horizontal: "left" };
    ws.getColumn(idx + 1).width = col.width || 20;
  });
  headerRow.height = 24;

  rows.forEach((r, rowIndex) => {
    const excelRow = ws.getRow(5 + rowIndex);
    columns.forEach((col, colIndex) => {
      const val = r[col.key];
      excelRow.getCell(colIndex + 1).value = val === null || val === undefined ? "" : val;
    });
  });

  if (summaryLines && summaryLines.length > 0) {
    let startRow = 6 + rows.length;
    summaryLines.forEach((line) => {
      const cell = ws.getCell(startRow, 1);
      cell.value = line;
      cell.font = { bold: true, size: 10, color: { argb: "FF064E3B" } };
      startRow++;
    });
  }
}

/**
 * Exporta un reporte tabular a Excel (.xlsx) con hoja "Resumen" + una pestaña por cada mes.
 */
export async function exportToExcel(payload: ExportPayload): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Tienda Ocumare 2 ERP";
  wb.created = new Date();

  const subtitle = payload.subtitle || `Generado: ${new Date().toLocaleString("es-VE")}`;
  const usedNames = new Set<string>();

  if (payload.monthly) {
    const { sheetPrefix, dateKey } = payload.monthly;
    const grupos = new Map<string, { sortKey: string; label: string; rows: Record<string, any>[] }>();

    for (const row of payload.rows) {
      const { sortKey, label } = obtenerClaveMes(row[dateKey]);
      const actual = grupos.get(sortKey);
      if (actual) {
        actual.rows.push(row);
      } else {
        grupos.set(sortKey, { sortKey, label, rows: [row] });
      }
    }

    const gruposOrdenados = Array.from(grupos.values()).sort((a, b) =>
      b.sortKey.localeCompare(a.sortKey)
    );

    // 1. Hoja "Resumen"
    const wsResumen = wb.addWorksheet(sanitizeSheetName("Resumen", usedNames), {
      views: [{ state: "frozen", ySplit: 4 }],
    });
    const resumenRows = gruposOrdenados.map((g) => ({
      mes: g.label,
      registros: g.rows.length,
    }));
    llenarHojaTabular(
      wsResumen,
      `${payload.title} — Resumen`,
      subtitle,
      [
        { header: "Mes", key: "mes", width: 24 },
        { header: "Cantidad de Registros", key: "registros", width: 24 },
      ],
      resumenRows,
      payload.summaryLines
    );

    // 2. Una pestaña por cada mes (máx. 31 chars, ej: "Inventario Mayo 2026")
    for (const g of gruposOrdenados) {
      const sheetTitle = sanitizeSheetName(`${sheetPrefix} ${g.label}`, usedNames);
      const wsMes = wb.addWorksheet(sheetTitle, {
        views: [{ state: "frozen", ySplit: 4 }],
      });
      llenarHojaTabular(
        wsMes,
        `${payload.title} (${g.label})`,
        subtitle,
        payload.columns,
        g.rows,
        [`Registros en ${g.label}: ${g.rows.length}`]
      );
    }
  } else {
    const ws = wb.addWorksheet(sanitizeSheetName("Reporte", usedNames), {
      views: [{ state: "frozen", ySplit: 4 }],
    });
    llenarHojaTabular(ws, payload.title, subtitle, payload.columns, payload.rows, payload.summaryLines);
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  triggerDownload(blob, `${payload.fileName}.xlsx`);
}

/**
 * Exporta un reporte tabular a PDF (.pdf) paginado automáticamente.
 */
export function exportToPdf(payload: ExportPayload): void {
  const isWide = payload.columns.length > 6;
  const doc = new jsPDF({
    orientation: isWide ? "landscape" : "portrait",
    unit: "pt",
    format: "a4",
  });

  doc.setFillColor(6, 78, 59);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 56, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.text(payload.title, 32, 26);

  doc.setFontSize(9);
  doc.setTextColor(217, 249, 157);
  doc.text(
    payload.subtitle || `Generado: ${new Date().toLocaleString("es-VE")}`,
    32,
    43
  );

  const head = [payload.columns.map((c) => c.header)];
  const body = payload.rows.map((r) =>
    payload.columns.map((c) => {
      const v = r[c.key];
      return v === null || v === undefined ? "" : String(v);
    })
  );

  autoTable(doc, {
    startY: 70,
    head,
    body,
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [6, 78, 59], textColor: [255, 255, 255], fontStyle: "bold" },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 28, right: 28 },
  });

  if (payload.summaryLines && payload.summaryLines.length > 0) {
    const finalY = ((doc as any).lastAutoTable?.finalY || 90) + 18;
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(10);
    payload.summaryLines.forEach((line, idx) => {
      doc.text(line, 32, finalY + idx * 15);
    });
  }

  doc.save(`${payload.fileName}.pdf`);
}

/**
 * Exporta un reporte estructurado a Word (.docx).
 */
export async function exportToDocx(payload: ExportPayload): Promise<void> {
  const headerCells = payload.columns.map(
    (col) =>
      new TableCell({
        shading: { fill: "064E3B" },
        children: [
          new Paragraph({
            children: [
              new TextRun({ text: col.header, bold: true, color: "FFFFFF", size: 18 }),
            ],
          }),
        ],
      })
  );

  const dataRows = payload.rows.map(
    (r) =>
      new TableRow({
        children: payload.columns.map(
          (col) =>
            new TableCell({
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: r[col.key] !== null && r[col.key] !== undefined ? String(r[col.key]) : "",
                      size: 17,
                    }),
                  ],
                }),
              ],
            })
        ),
      })
  );

  const children: (Paragraph | Table)[] = [
    new Paragraph({
      text: payload.title,
      heading: HeadingLevel.HEADING_1,
      alignment: AlignmentType.LEFT,
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: payload.subtitle || `Generado: ${new Date().toLocaleString("es-VE")}`,
          italics: true,
          color: "64748B",
          size: 18,
        }),
      ],
      spacing: { after: 200 },
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [new TableRow({ children: headerCells }), ...dataRows],
    }),
  ];

  if (payload.summaryLines && payload.summaryLines.length > 0) {
    children.push(new Paragraph({ text: "", spacing: { before: 200 } }));
    payload.summaryLines.forEach((line) => {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: line, bold: true, size: 20 })],
        })
      );
    });
  }

  const doc = new Document({
    sections: [{ children }],
  });

  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, `${payload.fileName}.docx`);
}
