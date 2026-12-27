-- =============================================================================
-- Tabla de reseñas reales de clientes (moderadas por admin antes de publicarse)
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.resenas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre_cliente text NOT NULL,
  ciudad text,
  calificacion integer NOT NULL CHECK (calificacion >= 1 AND calificacion <= 5),
  comentario text NOT NULL,
  orden_codigo text,
  aprobada boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_resenas_aprobada_created
  ON public.resenas (aprobada, created_at DESC);

ALTER TABLE public.resenas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "resenas_public_select_aprobadas" ON public.resenas;
CREATE POLICY "resenas_public_select_aprobadas"
  ON public.resenas FOR SELECT
  TO anon, authenticated
  USING (aprobada = true);

DROP POLICY IF EXISTS "resenas_admin_select_all" ON public.resenas;
CREATE POLICY "resenas_admin_select_all"
  ON public.resenas FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "resenas_public_insert" ON public.resenas;
CREATE POLICY "resenas_public_insert"
  ON public.resenas FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    length(trim(nombre_cliente)) >= 2
    AND length(trim(comentario)) >= 5
    AND calificacion >= 1
    AND calificacion <= 5
    AND aprobada = false
  );

DROP POLICY IF EXISTS "resenas_admin_update" ON public.resenas;
CREATE POLICY "resenas_admin_update"
  ON public.resenas FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "resenas_admin_delete" ON public.resenas;
CREATE POLICY "resenas_admin_delete"
  ON public.resenas FOR DELETE
  TO authenticated
  USING (public.is_admin());

DROP TRIGGER IF EXISTS tr_audit_resenas ON public.resenas;
CREATE TRIGGER tr_audit_resenas
  AFTER INSERT OR UPDATE OR DELETE ON public.resenas
  FOR EACH ROW EXECUTE FUNCTION public.fn_audit_trigger();

DO $$
BEGIN
  EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.resenas';
EXCEPTION WHEN duplicate_object THEN
  NULL;
END;
$$;
