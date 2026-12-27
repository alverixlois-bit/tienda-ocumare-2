-- =============================================================================
-- Migración v2: Limpieza de pruebas, costo_usd/variantes en productos,
-- tabla errores_sistema, triggers automáticos de auditoría (antes/después)
-- y Realtime para auditoria_logs / errores_sistema.
-- =============================================================================

-- 1. Limpieza de filas de prueba solicitadas
DELETE FROM public.mensajes_chat WHERE id = '20045413-ac96-471d-9817-2907ea110b98';
DELETE FROM public.chat_mensajes WHERE id = '4913ab86-6c0c-40d7-ae85-3079ee88c168';

-- Reasignar cualquier producto que apunte a la categoría duplicada 'tecnologia' hacia 'tecnologia-electronica' y eliminarla
UPDATE public.productos
SET categoria_id = '78707359-1c48-49b2-8706-ae18b8dec5d5'
WHERE categoria_id = '98a82d84-bdb0-4611-9f29-497984b1d5b6';

DELETE FROM public.categorias
WHERE id = '98a82d84-bdb0-4611-9f29-497984b1d5b6'
  AND slug = 'tecnologia';

-- 2. Agregar costo_usd (para ganancia real) y variantes (jsonb, sin tallas falsas) en productos
ALTER TABLE public.productos
  ADD COLUMN IF NOT EXISTS costo_usd numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS variantes jsonb NOT NULL DEFAULT '[]'::jsonb;

-- 3. Tabla real de errores del sistema
CREATE TABLE IF NOT EXISTS public.errores_sistema (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  modulo text NOT NULL,
  accion text,
  mensaje text NOT NULL,
  detalle jsonb DEFAULT '{}'::jsonb,
  severidad text NOT NULL DEFAULT 'error' CHECK (severidad IN ('info', 'warning', 'error', 'critical')),
  usuario_id uuid,
  usuario_email text,
  resuelto boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_errores_sistema_created_at
  ON public.errores_sistema (created_at DESC);

ALTER TABLE public.errores_sistema ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "errores_sistema_admin_all" ON public.errores_sistema;
CREATE POLICY "errores_sistema_admin_all"
  ON public.errores_sistema FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 4. Función genérica de auditoría automática (antes/después) en PostgreSQL
CREATE OR REPLACE FUNCTION public.fn_audit_trigger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_email text := 'sistema';
  v_alias text := NULL;
  v_accion text;
  v_detalles jsonb;
  v_registro_id text;
BEGIN
  IF v_uid IS NOT NULL THEN
    SELECT COALESCE(pa.email, u.email, 'usuario_autenticado'), pa.alias
    INTO v_email, v_alias
    FROM auth.users u
    LEFT JOIN public.perfiles_admin pa ON pa.id = u.id
    WHERE u.id = v_uid;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_accion := TG_TABLE_NAME || '_creado';
    v_registro_id := COALESCE(to_jsonb(NEW)->>'id', '');
    v_detalles := jsonb_build_object(
      'tabla', TG_TABLE_NAME,
      'operacion', 'INSERT',
      'registro_id', v_registro_id,
      'despues', to_jsonb(NEW)
    );
  ELSIF TG_OP = 'UPDATE' THEN
    v_accion := TG_TABLE_NAME || '_actualizado';
    v_registro_id := COALESCE(to_jsonb(NEW)->>'id', '');

    -- Detectar específicamente cambio de tasa BCV
    IF TG_TABLE_NAME = 'configuracion_tienda'
       AND (to_jsonb(OLD)->>'tasa_bcv') IS DISTINCT FROM (to_jsonb(NEW)->>'tasa_bcv') THEN
      v_accion := 'tasa_bcv_cambiada';
    END IF;

    -- Detectar específicamente cambio de stock
    IF TG_TABLE_NAME = 'productos'
       AND (to_jsonb(OLD)->>'stock') IS DISTINCT FROM (to_jsonb(NEW)->>'stock') THEN
      v_accion := 'stock_modificado';
    END IF;

    v_detalles := jsonb_build_object(
      'tabla', TG_TABLE_NAME,
      'operacion', 'UPDATE',
      'registro_id', v_registro_id,
      'antes', to_jsonb(OLD),
      'despues', to_jsonb(NEW)
    );
  ELSIF TG_OP = 'DELETE' THEN
    v_accion := TG_TABLE_NAME || '_eliminado';
    v_registro_id := COALESCE(to_jsonb(OLD)->>'id', '');
    v_detalles := jsonb_build_object(
      'tabla', TG_TABLE_NAME,
      'operacion', 'DELETE',
      'registro_id', v_registro_id,
      'antes', to_jsonb(OLD)
    );
  END IF;

  INSERT INTO public.auditoria_logs (usuario, accion, detalles, admin_id, admin_alias)
  VALUES (COALESCE(v_email, 'sistema'), v_accion, v_detalles, v_uid, v_alias);

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.fn_audit_trigger() FROM PUBLIC, anon, authenticated;

-- Activar triggers en tablas críticas
DROP TRIGGER IF EXISTS tr_audit_productos ON public.productos;
CREATE TRIGGER tr_audit_productos
  AFTER INSERT OR UPDATE OR DELETE ON public.productos
  FOR EACH ROW EXECUTE FUNCTION public.fn_audit_trigger();

DROP TRIGGER IF EXISTS tr_audit_configuracion_tienda ON public.configuracion_tienda;
CREATE TRIGGER tr_audit_configuracion_tienda
  AFTER UPDATE ON public.configuracion_tienda
  FOR EACH ROW EXECUTE FUNCTION public.fn_audit_trigger();

DROP TRIGGER IF EXISTS tr_audit_ordenes ON public.ordenes;
CREATE TRIGGER tr_audit_ordenes
  AFTER INSERT OR UPDATE OR DELETE ON public.ordenes
  FOR EACH ROW EXECUTE FUNCTION public.fn_audit_trigger();

DROP TRIGGER IF EXISTS tr_audit_finanzas ON public.finanzas_movimientos;
CREATE TRIGGER tr_audit_finanzas
  AFTER INSERT OR DELETE ON public.finanzas_movimientos
  FOR EACH ROW EXECUTE FUNCTION public.fn_audit_trigger();

DROP TRIGGER IF EXISTS tr_audit_categorias ON public.categorias;
CREATE TRIGGER tr_audit_categorias
  AFTER INSERT OR UPDATE OR DELETE ON public.categorias
  FOR EACH ROW EXECUTE FUNCTION public.fn_audit_trigger();

DROP TRIGGER IF EXISTS tr_audit_cuentas ON public.cuentas_bancarias;
CREATE TRIGGER tr_audit_cuentas
  AFTER INSERT OR UPDATE OR DELETE ON public.cuentas_bancarias
  FOR EACH ROW EXECUTE FUNCTION public.fn_audit_trigger();

-- 5. Habilitar Realtime en auditoria_logs y errores_sistema
DO $$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['auditoria_logs', 'errores_sistema']
  LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END;
  END LOOP;
END;
$$;
