-- =============================================================================
-- Migración Comercial Integral:
-- 1. Multimoneda (moneda_secundaria + tasas_monedas en configuracion_tienda)
-- 2. Stock mínimo + Precios Mayor/Detal en productos
-- 3. Cuentas por cobrar / Fiados + Abonos
-- 4. Cierres de caja diarios
-- 5. RLS estricto (is_admin()), triggers de auditoría y Realtime
-- =============================================================================

-- 1. Multimoneda en configuracion_tienda
ALTER TABLE public.configuracion_tienda
  ADD COLUMN IF NOT EXISTS moneda_secundaria text NOT NULL DEFAULT 'VES',
  ADD COLUMN IF NOT EXISTS tasas_monedas jsonb NOT NULL DEFAULT jsonb_build_object(
    'VES', 896.12,
    'EUR', 0.92,
    'COP', 4150.00,
    'BRL', 5.80,
    'CLP', 950.00,
    'MXN', 20.10,
    'ARS', 1030.00,
    'PEN', 3.75,
    'GBP', 0.79
  );

UPDATE public.configuracion_tienda
SET tasas_monedas = jsonb_set(
  COALESCE(tasas_monedas, '{}'::jsonb),
  '{VES}',
  to_jsonb(COALESCE(NULLIF(tasa_bcv, 0), 896.12))
)
WHERE id = 1;

-- 2. Stock mínimo y precios al mayor en productos
ALTER TABLE public.productos
  ADD COLUMN IF NOT EXISTS stock_minimo integer NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS precio_mayor_usd numeric(12,2),
  ADD COLUMN IF NOT EXISTS min_cantidad_mayor integer NOT NULL DEFAULT 6;

CREATE INDEX IF NOT EXISTS idx_productos_stock_reorden
  ON public.productos (activo, stock, stock_minimo);

-- 3. Cuentas por cobrar / Fiados + Abonos
CREATE TABLE IF NOT EXISTS public.cuentas_por_cobrar (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_nombre text NOT NULL,
  cliente_telefono text,
  cliente_cedula text,
  concepto text NOT NULL,
  monto_total_usd numeric(12,2) NOT NULL CHECK (monto_total_usd >= 0),
  saldo_pendiente_usd numeric(12,2) NOT NULL CHECK (saldo_pendiente_usd >= 0),
  fecha_limite date,
  estatus text NOT NULL DEFAULT 'pendiente' CHECK (estatus IN ('pendiente', 'parcial', 'pagada', 'vencida')),
  orden_id uuid REFERENCES public.ordenes(id) ON DELETE SET NULL,
  notas text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.abonos_cobrar (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cuenta_id uuid NOT NULL REFERENCES public.cuentas_por_cobrar(id) ON DELETE CASCADE,
  monto_usd numeric(12,2) NOT NULL CHECK (monto_usd > 0),
  metodo_pago text NOT NULL DEFAULT 'efectivo_usd',
  referencia text,
  notas text,
  admin_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cxc_estatus_fecha
  ON public.cuentas_por_cobrar (estatus, fecha_limite);

CREATE INDEX IF NOT EXISTS idx_abonos_cobrar_cuenta
  ON public.abonos_cobrar (cuenta_id, created_at DESC);

ALTER TABLE public.cuentas_por_cobrar ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.abonos_cobrar ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cxc_admin_all" ON public.cuentas_por_cobrar;
CREATE POLICY "cxc_admin_all"
  ON public.cuentas_por_cobrar FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "abonos_cobrar_admin_all" ON public.abonos_cobrar;
CREATE POLICY "abonos_cobrar_admin_all"
  ON public.abonos_cobrar FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 4. Cierres de caja diarios
CREATE TABLE IF NOT EXISTS public.cierres_caja (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fecha_cierre date NOT NULL DEFAULT CURRENT_DATE,
  tasa_bcv numeric(12,4) NOT NULL DEFAULT 0,
  esperado_pago_movil_usd numeric(12,2) NOT NULL DEFAULT 0,
  contado_pago_movil_usd numeric(12,2) NOT NULL DEFAULT 0,
  esperado_efectivo_usd numeric(12,2) NOT NULL DEFAULT 0,
  contado_efectivo_usd numeric(12,2) NOT NULL DEFAULT 0,
  esperado_efectivo_ves numeric(14,2) NOT NULL DEFAULT 0,
  contado_efectivo_ves numeric(14,2) NOT NULL DEFAULT 0,
  esperado_zelle_usd numeric(12,2) NOT NULL DEFAULT 0,
  contado_zelle_usd numeric(12,2) NOT NULL DEFAULT 0,
  esperado_punto_usd numeric(12,2) NOT NULL DEFAULT 0,
  contado_punto_usd numeric(12,2) NOT NULL DEFAULT 0,
  total_esperado_usd numeric(12,2) NOT NULL DEFAULT 0,
  total_contado_usd numeric(12,2) NOT NULL DEFAULT 0,
  diferencia_usd numeric(12,2) NOT NULL DEFAULT 0,
  observaciones text,
  admin_id uuid,
  admin_email text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cierres_caja_fecha
  ON public.cierres_caja (fecha_cierre DESC, created_at DESC);

ALTER TABLE public.cierres_caja ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cierres_caja_admin_all" ON public.cierres_caja;
CREATE POLICY "cierres_caja_admin_all"
  ON public.cierres_caja FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 5. Triggers de auditoría automática
DROP TRIGGER IF EXISTS tr_cxc_updated_at ON public.cuentas_por_cobrar;
CREATE TRIGGER tr_cxc_updated_at
  BEFORE UPDATE ON public.cuentas_por_cobrar
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS tr_audit_cxc ON public.cuentas_por_cobrar;
CREATE TRIGGER tr_audit_cxc
  AFTER INSERT OR UPDATE OR DELETE ON public.cuentas_por_cobrar
  FOR EACH ROW EXECUTE FUNCTION public.fn_audit_trigger();

DROP TRIGGER IF EXISTS tr_audit_abonos_cobrar ON public.abonos_cobrar;
CREATE TRIGGER tr_audit_abonos_cobrar
  AFTER INSERT OR DELETE ON public.abonos_cobrar
  FOR EACH ROW EXECUTE FUNCTION public.fn_audit_trigger();

DROP TRIGGER IF EXISTS tr_audit_cierres_caja ON public.cierres_caja;
CREATE TRIGGER tr_audit_cierres_caja
  AFTER INSERT OR DELETE ON public.cierres_caja
  FOR EACH ROW EXECUTE FUNCTION public.fn_audit_trigger();

-- 6. Realtime
DO $$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['cuentas_por_cobrar', 'abonos_cobrar', 'cierres_caja']
  LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END;
  END LOOP;
END;
$$;
