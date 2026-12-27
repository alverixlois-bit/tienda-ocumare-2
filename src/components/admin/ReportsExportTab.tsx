"use client";

import React, { useState } from "react";
import {
  FileDown,
  FileSpreadsheet,
  FileText,
  Package,
  ShoppingBag,
  DollarSign,
  AlertTriangle,
  History,
  RefreshCw,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { listarProductos, listarCategorias } from "@/services/catalog.service";
import { listarOrdenes } from "@/services/orders.service";
import { exportToExcel, exportToPdf, exportToDocx, type ExportPayload } from "@/lib/exporters";

interface ReportsExportTabProps {
  tasaBcv: number;
  showToast: (msg: string, type: "success" | "error" | "info") => void;
}

type ReporteTipo = "inventario" | "ventas" | "finanzas" | "errores" | "auditoria";
type FormatoSalida = "xlsx" | "pdf" | "docx";

export function ReportsExportTab({ tasaBcv, showToast }: ReportsExportTabProps) {
  const [desde, setDesde] = useState<string>("");
  const [hasta, setHasta] = useState<string>("");
  const [generando, setGenerando] = useState<string | null>(null);

  function filtrarPorFecha<T extends { created_at?: string }>(items: T[]): T[] {
    return items.filter((it) => {
      if (!it.created_at) return true;
      const fecha = new Date(it.created_at).getTime();
      if (desde && fecha < new Date(`${desde}T00:00:00`).getTime()) return false;
      if (hasta && fecha > new Date(`${hasta}T23:59:59`).getTime()) return false;
      return true;
    });
  }

  async function generarReporte(tipo: ReporteTipo, formato: FormatoSalida) {
    const key = `${tipo}-${formato}`;
    setGenerando(key);

    try {
      const supabase = createClient();
      const sb = supabase as any;
      const fechaSufijo = new Date().toISOString().slice(0, 10);
      const rangoTexto =
        desde || hasta ? `Rango: ${desde || "inicio"} a ${hasta || "hoy"}` : "Histórico completo";

      let payload: ExportPayload;

      if (tipo === "inventario") {
        const [prodRes, catRes] = await Promise.all([
          listarProductos(supabase, { soloActivos: false }),
          listarCategorias(supabase, { soloActivas: false }),
        ]);
        if (prodRes.error) throw new Error(prodRes.error);

        const catMap = new Map(catRes.data.map((c) => [c.id, c.nombre]));
        let totalInversionUsd = 0;
        let totalValorVentaUsd = 0;

        const rows = prodRes.data.map((p: any) => {
          const stock = Number(p.stock || 0);
          const precio = Number(p.precio_usd || 0);
          const costo = Number(p.costo_usd || 0);
          totalInversionUsd += costo * stock;
          totalValorVentaUsd += precio * stock;

          return {
            raw_fecha: p.updated_at || p.created_at,
            sku: p.sku || "—",
            nombre: p.nombre,
            categoria: catMap.get(p.categoria_id || "") || "General / Sin Clasificar",
            precio_usd: precio.toFixed(2),
            costo_usd: costo.toFixed(2),
            precio_ves: tasaBcv > 0 ? (precio * tasaBcv).toFixed(2) : "0.00",
            stock,
            inversion_usd: (costo * stock).toFixed(2),
            activo: p.activo ? "SI" : "NO",
          };
        });

        payload = {
          fileName: `inventario-completo-${fechaSufijo}`,
          title: "Inventario Completo de Productos",
          subtitle: `Tasa BCV: Bs. ${tasaBcv.toFixed(2)} | Generado: ${new Date().toLocaleString("es-VE")}`,
          monthly: { sheetPrefix: "Inventario", dateKey: "raw_fecha" },
          columns: [
            { header: "SKU", key: "sku", width: 14 },
            { header: "Nombre", key: "nombre", width: 28 },
            { header: "Categoría", key: "categoria", width: 22 },
            { header: "Precio USD", key: "precio_usd", width: 12 },
            { header: "Costo USD", key: "costo_usd", width: 12 },
            { header: "Precio Bs.", key: "precio_ves", width: 14 },
            { header: "Stock", key: "stock", width: 10 },
            { header: "Inversión USD", key: "inversion_usd", width: 14 },
            { header: "Activo", key: "activo", width: 10 },
          ],
          rows,
          summaryLines: [
            `Total artículos: ${rows.length}`,
            `Inversión total en stock (Costo): $${totalInversionUsd.toFixed(2)}`,
            `Valor comercial estimado en stock: $${totalValorVentaUsd.toFixed(2)}`,
          ],
        };
      } else if (tipo === "ventas") {
        const ordRes = await listarOrdenes(supabase);
        if (ordRes.error) throw new Error(ordRes.error);
        const filtradas = filtrarPorFecha(ordRes.data);

        const totalFacturado = filtradas.reduce((a, o) => a + Number(o.total_usd || 0), 0);
        const totalAbonado = filtradas.reduce((a, o) => a + Number(o.monto_abonado_usd || 0), 0);
        const totalSaldo = filtradas.reduce((a, o) => a + Number(o.saldo_pendiente_usd || 0), 0);

        payload = {
          fileName: `pedidos-ventas-pagos-${fechaSufijo}`,
          title: "Reporte de Compras, Ventas, Pedidos y Pagos",
          subtitle: `${rangoTexto} | Generado: ${new Date().toLocaleString("es-VE")}`,
          monthly: { sheetPrefix: "Pedidos", dateKey: "raw_fecha" },
          columns: [
            { header: "Orden", key: "numero", width: 14 },
            { header: "Fecha", key: "fecha", width: 18 },
            { header: "Cliente", key: "cliente", width: 24 },
            { header: "Cédula", key: "cedula", width: 14 },
            { header: "Total USD", key: "total", width: 12 },
            { header: "Abonado USD", key: "abonado", width: 12 },
            { header: "Saldo USD", key: "saldo", width: 12 },
            { header: "Referencia", key: "referencia", width: 16 },
            { header: "Estatus", key: "estatus", width: 16 },
          ],
          rows: filtradas.map((o) => ({
            raw_fecha: o.created_at,
            numero: o.numero,
            fecha: new Date(o.created_at).toLocaleDateString("es-VE"),
            cliente: o.cliente_nombre,
            cedula: o.cliente_cedula || "—",
            total: Number(o.total_usd || 0).toFixed(2),
            abonado: Number(o.monto_abonado_usd || 0).toFixed(2),
            saldo: Number(o.saldo_pendiente_usd || 0).toFixed(2),
            referencia: o.referencia_pago || "—",
            estatus: o.estado,
          })),
          summaryLines: [
            `Total órdenes: ${filtradas.length}`,
            `Total vendido: $${totalFacturado.toFixed(2)} | Total cobrado: $${totalAbonado.toFixed(2)} | Por cobrar: $${totalSaldo.toFixed(2)}`,
          ],
        };
      } else if (tipo === "finanzas") {
        const [{ data: movs, error: movErr }, prodRes] = await Promise.all([
          sb.from("finanzas_movimientos").select("*").order("created_at", { ascending: false }),
          listarProductos(supabase, { soloActivos: false }),
        ]);
        if (movErr) throw movErr;

        const filtrados = filtrarPorFecha<any>(Array.isArray(movs) ? movs : []);
        const ingresos = filtrados
          .filter((m) => m.tipo === "ingreso")
          .reduce((a, m) => a + Number(m.monto_usd || 0), 0);
        const egresos = filtrados
          .filter((m) => m.tipo === "egreso")
          .reduce((a, m) => a + Number(m.monto_usd || 0), 0);
        const inversionStock = prodRes.data.reduce(
          (a: number, p: any) => a + Number(p.costo_usd || 0) * Number(p.stock || 0),
          0
        );
        const gananciaReal = ingresos - egresos;

        payload = {
          fileName: `finanzas-ganancia-real-${fechaSufijo}`,
          title: "Reporte Financiero (Ingresos, Egresos, Inversión y Ganancia Real)",
          subtitle: `${rangoTexto} | Generado: ${new Date().toLocaleString("es-VE")}`,
          monthly: { sheetPrefix: "Finanzas", dateKey: "raw_fecha" },
          columns: [
            { header: "Fecha", key: "fecha", width: 18 },
            { header: "Tipo", key: "tipo", width: 12 },
            { header: "Categoría", key: "categoria", width: 18 },
            { header: "Concepto", key: "concepto", width: 32 },
            { header: "Método", key: "metodo", width: 16 },
            { header: "Monto USD", key: "monto_usd", width: 14 },
            { header: "Monto Bs.", key: "monto_ves", width: 16 },
          ],
          rows: filtrados.map((m) => ({
            raw_fecha: m.created_at,
            fecha: new Date(m.created_at).toLocaleString("es-VE"),
            tipo: String(m.tipo).toUpperCase(),
            categoria: m.categoria,
            concepto: m.concepto,
            metodo: m.metodo_pago,
            monto_usd: Number(m.monto_usd || 0).toFixed(2),
            monto_ves: Number(m.monto_ves || 0).toFixed(2),
          })),
          summaryLines: [
            `Ingresos totales: $${ingresos.toFixed(2)} | Egresos / Gastos: $${egresos.toFixed(2)}`,
            `Inversión actual en inventario (costo_usd * stock): $${inversionStock.toFixed(2)}`,
            `Ganancia Neta Real (Ingresos - Egresos): $${gananciaReal.toFixed(2)}`,
          ],
        };
      } else if (tipo === "errores") {
        const { data: errs, error } = await sb
          .from("errores_sistema")
          .select("*")
          .order("created_at", { ascending: false });
        if (error) throw error;

        const filtrados = filtrarPorFecha<any>(Array.isArray(errs) ? errs : []);
        payload = {
          fileName: `errores-sistema-${fechaSufijo}`,
          title: "Reporte de Errores y Problemas del Sistema",
          subtitle: `${rangoTexto} | Generado: ${new Date().toLocaleString("es-VE")}`,
          monthly: { sheetPrefix: "Errores", dateKey: "raw_fecha" },
          columns: [
            { header: "Fecha", key: "fecha", width: 20 },
            { header: "Módulo", key: "modulo", width: 18 },
            { header: "Severidad", key: "severidad", width: 12 },
            { header: "Mensaje", key: "mensaje", width: 42 },
            { header: "Usuario", key: "usuario", width: 24 },
          ],
          rows: filtrados.map((e) => ({
            raw_fecha: e.created_at,
            fecha: new Date(e.created_at).toLocaleString("es-VE"),
            modulo: e.modulo,
            severidad: e.severidad,
            mensaje: e.mensaje,
            usuario: e.usuario_email || "sistema",
          })),
          summaryLines: [`Total errores registrados: ${filtrados.length}`],
        };
      } else {
        const { data: logs, error } = await sb
          .from("auditoria_logs")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(500);
        if (error) throw error;

        const filtrados = filtrarPorFecha<any>(Array.isArray(logs) ? logs : []);
        payload = {
          fileName: `auditoria-sesiones-cambios-${fechaSufijo}`,
          title: "Historial de Auditoría, Modificaciones y Sesiones Admin",
          subtitle: `${rangoTexto} | Generado: ${new Date().toLocaleString("es-VE")}`,
          monthly: { sheetPrefix: "Auditoria", dateKey: "raw_fecha" },
          columns: [
            { header: "Fecha", key: "fecha", width: 20 },
            { header: "Usuario", key: "usuario", width: 24 },
            { header: "Alias", key: "alias", width: 14 },
            { header: "Acción", key: "accion", width: 24 },
            { header: "Tabla / Módulo", key: "tabla", width: 18 },
            { header: "Resumen", key: "resumen", width: 40 },
          ],
          rows: filtrados.map((l) => {
            const det = l.detalles || {};
            return {
              raw_fecha: l.created_at,
              fecha: new Date(l.created_at).toLocaleString("es-VE"),
              usuario: l.usuario,
              alias: l.admin_alias || "—",
              accion: l.accion,
              tabla: det.tabla || "sistema",
              resumen: JSON.stringify(det).slice(0, 140),
            };
          }),
          summaryLines: [`Total eventos de auditoría exportados: ${filtrados.length}`],
        };
      }

      if (formato === "xlsx") await exportToExcel(payload);
      else if (formato === "pdf") exportToPdf(payload);
      else await exportToDocx(payload);

      showToast(`Reporte ${tipo} descargado en .${formato}`, "success");
    } catch (err: any) {
      showToast(err?.message || "Error al generar el reporte", "error");
    } finally {
      setGenerando(null);
    }
  }

  const tarjetas: {
    tipo: ReporteTipo;
    titulo: string;
    desc: string;
    icon: React.ElementType;
  }[] = [
    {
      tipo: "inventario",
      titulo: "Inventario Completo",
      desc: "Productos, SKU, categorías, precio USD/Bs., costo unitario, stock e inversión.",
      icon: Package,
    },
    {
      tipo: "ventas",
      titulo: "Compras, Ventas, Pedidos y Pagos",
      desc: "Órdenes registradas, abonos del 50%, saldos pendientes, referencias y estatus.",
      icon: ShoppingBag,
    },
    {
      tipo: "finanzas",
      titulo: "Finanzas & Ganancia Real",
      desc: "Ingresos, egresos, gastos, inversión en inventario y utilidad neta real.",
      icon: DollarSign,
    },
    {
      tipo: "errores",
      titulo: "Errores y Problemas del Sistema",
      desc: "Incidencias capturadas en Server Actions, uploads o base de datos.",
      icon: AlertTriangle,
    },
    {
      tipo: "auditoria",
      titulo: "Auditoría, Cambios y Sesiones",
      desc: "Modificaciones (tasa BCV, stock, productos) e inicios/cierres de sesión admin.",
      icon: History,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
            <FileDown className="w-5 h-5 text-[#84CC16]" />
            Centro de Exportaciones (Excel · PDF · Word)
          </h3>
          <p className="text-xs text-slate-400">
            Descarga reportes reales desde Supabase filtrados por fecha.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div>
            <label className="text-[10px] text-slate-400 block mb-1">Desde</label>
            <input
              type="date"
              value={desde}
              onChange={(e) => setDesde(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
            />
          </div>
          <div>
            <label className="text-[10px] text-slate-400 block mb-1">Hasta</label>
            <input
              type="date"
              value={hasta}
              onChange={(e) => setHasta(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {tarjetas.map((t) => {
          const Icon = t.icon;
          return (
            <div
              key={t.tipo}
              className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 flex flex-col justify-between gap-4"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#064E3B]/60 text-[#84CC16] flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-bold text-white text-sm">{t.titulo}</h4>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">{t.desc}</p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800">
                {(["xlsx", "pdf", "docx"] as FormatoSalida[]).map((fmt) => {
                  const loadingThis = generando === `${t.tipo}-${fmt}`;
                  return (
                    <button
                      key={fmt}
                      type="button"
                      disabled={Boolean(generando)}
                      onClick={() => generarReporte(t.tipo, fmt)}
                      className="py-2 px-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                    >
                      {loadingThis ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#84CC16]" />
                      ) : fmt === "xlsx" ? (
                        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <FileText className="w-3.5 h-3.5 text-cyan-400" />
                      )}
                      <span>.{fmt.toUpperCase()}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
