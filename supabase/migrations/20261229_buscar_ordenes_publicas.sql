-- RPC segura para búsqueda de órdenes por código de orden o teléfono
-- Nunca expone datos sensibles (cédula, dirección exacta, etc.) ni permite volcado masivo.
CREATE OR REPLACE FUNCTION public.buscar_ordenes_publicas(p_consulta text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_clean text := trim(coalesce(p_consulta, ''));
  v_digits text := regexp_replace(v_clean, '\D', '', 'g');
  v_result jsonb := '[]'::jsonb;
BEGIN
  IF v_clean = '' THEN
    RETURN '[]'::jsonb;
  END IF;

  -- Si parece búsqueda por teléfono (al menos 7 dígitos) o por código de orden (al menos 3 chars)
  IF length(v_digits) >= 7 THEN
    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', sub.id,
          'codigo_orden', sub.codigo_orden,
          'fecha', sub.created_at,
          'updated_at', sub.updated_at,
          'total_usd', sub.total_usd,
          'estatus', sub.estatus,
          'cliente_nombre', sub.cliente_nombre
        )
        ORDER BY sub.created_at DESC
      ),
      '[]'::jsonb
    )
    INTO v_result
    FROM (
      SELECT o.id, o.codigo_orden, o.created_at, o.updated_at, o.total_usd, o.estatus, o.cliente_nombre
      FROM public.ordenes o
      WHERE right(regexp_replace(coalesce(o.cliente_telefono, ''), '\D', '', 'g'), 10) = right(v_digits, 10)
         OR regexp_replace(coalesce(o.cliente_telefono, ''), '\D', '', 'g') LIKE '%' || v_digits || '%'
      ORDER BY o.created_at DESC
      LIMIT 10
    ) sub;
  ELSIF length(v_clean) >= 3 THEN
    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', sub.id,
          'codigo_orden', sub.codigo_orden,
          'fecha', sub.created_at,
          'updated_at', sub.updated_at,
          'total_usd', sub.total_usd,
          'estatus', sub.estatus,
          'cliente_nombre', sub.cliente_nombre
        )
        ORDER BY sub.created_at DESC
      ),
      '[]'::jsonb
    )
    INTO v_result
    FROM (
      SELECT o.id, o.codigo_orden, o.created_at, o.updated_at, o.total_usd, o.estatus, o.cliente_nombre
      FROM public.ordenes o
      WHERE upper(o.codigo_orden) = upper(v_clean)
         OR upper(o.codigo_orden) = upper('#' || v_clean)
         OR upper(o.codigo_orden) LIKE '%' || upper(replace(v_clean, '#', '')) || '%'
         OR o.id::text = v_clean
      ORDER BY o.created_at DESC
      LIMIT 10
    ) sub;
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.buscar_ordenes_publicas(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.buscar_ordenes_publicas(text) TO anon, authenticated;
