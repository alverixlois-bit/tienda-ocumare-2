-- =============================================================================
-- Migración integral: Esquema ERP en productos, RBAC/RLS estricto, Storage
-- privado para comprobantes, search_path seguro y Realtime completo.
-- Proyecto: tienda ocumare 2 (reuxghaeoitjzmvouuzt)
-- =============================================================================

-- 1. Corregir typo en correo de perfiles_admin para coincidir con auth.users
UPDATE public.perfiles_admin
SET email = 'averixlois@gmail.com'
WHERE id = '6cb39b48-b5c0-430b-98c6-cb2b0c038959'
  AND email = 'alverixlois@gmail.com';

-- 2. Columnas ERP faltantes y defaults seguros en public.productos
ALTER TABLE public.productos
  ADD COLUMN IF NOT EXISTS sku text,
  ADD COLUMN IF NOT EXISTS prioridad integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS tag_promo text,
  ADD COLUMN IF NOT EXISTS caracteristicas text,
  ADD COLUMN IF NOT EXISTS modo_uso text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.productos
  ALTER COLUMN imagenes SET DEFAULT '{}'::text[];

ALTER TABLE public.categorias
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.puntos_entrega
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_productos_activo_posicion
  ON public.productos (activo, prioridad, posicion_orden);

CREATE INDEX IF NOT EXISTS idx_productos_categoria_id
  ON public.productos (categoria_id);

CREATE INDEX IF NOT EXISTS idx_productos_sku
  ON public.productos (sku)
  WHERE sku IS NOT NULL AND sku <> '';

-- Trigger genérico para mantener updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_productos_updated_at ON public.productos;
CREATE TRIGGER tr_productos_updated_at
  BEFORE UPDATE ON public.productos
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS tr_categorias_updated_at ON public.categorias;
CREATE TRIGGER tr_categorias_updated_at
  BEFORE UPDATE ON public.categorias
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 3. Fijar search_path en descontar_inventario() (fix advisor WARN)
CREATE OR REPLACE FUNCTION public.descontar_inventario()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.productos
  SET stock = GREATEST(0, stock - NEW.cantidad),
      updated_at = now()
  WHERE id = NEW.producto_id;
  RETURN NEW;
END;
$$;

-- 4. Unificar tasa BCV oficial (896.12) en configuracion_tienda y sincronizar tienda_config
INSERT INTO public.configuracion_tienda (id, tasa_bcv, updated_at)
VALUES (1, 896.1200, now())
ON CONFLICT (id) DO UPDATE
SET tasa_bcv = 896.1200,
    updated_at = now();

UPDATE public.tienda_config
SET tasa_bcv = 896.1200,
    updated_at = now()
WHERE id = 1;

-- 5. Función de rol admin/vendedor (RBAC real en PostgreSQL)
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.perfiles_admin pa
    WHERE pa.id = (SELECT auth.uid())
      AND pa.grado IN (1, 2)
  ) OR EXISTS (
    SELECT 1
    FROM public.admin_perfiles ap
    WHERE ap.id = (SELECT auth.uid())
      AND ap.rol IN ('superadmin', 'operador', 'logistica')
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated;

-- 6. Función segura para consulta pública de una orden específica por código o UUID
-- (Permite rastreo al comprador sin exponer toda la tabla ordenes vía anon SELECT)
CREATE OR REPLACE FUNCTION public.obtener_orden_publica(p_identificador text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_clean text := trim(coalesce(p_identificador, ''));
  v_result jsonb;
BEGIN
  IF v_clean = '' THEN
    RETURN NULL;
  END IF;

  SELECT to_jsonb(o.*)
  INTO v_result
  FROM public.ordenes o
  WHERE upper(o.codigo_orden) = upper(v_clean)
     OR upper(o.codigo_orden) = upper('#' || v_clean)
     OR o.id::text = v_clean
  LIMIT 1;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.obtener_orden_publica(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.obtener_orden_publica(text) TO anon, authenticated;

-- 7. Habilitar RLS en las 5 tablas que estaban desprotegidas
ALTER TABLE public.configuracion_tienda ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categorias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pedido_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mensajes_chat ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.perfiles_admin ENABLE ROW LEVEL SECURITY;

-- 8. Limpiar políticas previas permisivas o inseguras y aplicar RBAC estricto

-- productos
DROP POLICY IF EXISTS "Admin control productos" ON public.productos;
DROP POLICY IF EXISTS "Lectura publica productos" ON public.productos;
DROP POLICY IF EXISTS "productos_public_select" ON public.productos;
DROP POLICY IF EXISTS "productos_admin_all" ON public.productos;

CREATE POLICY "productos_public_select"
  ON public.productos FOR SELECT
  TO anon, authenticated
  USING (activo = true);

CREATE POLICY "productos_admin_all"
  ON public.productos FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- categorias
DROP POLICY IF EXISTS "categorias_public_select" ON public.categorias;
DROP POLICY IF EXISTS "categorias_admin_all" ON public.categorias;

CREATE POLICY "categorias_public_select"
  ON public.categorias FOR SELECT
  TO anon, authenticated
  USING (activo = true);

CREATE POLICY "categorias_admin_all"
  ON public.categorias FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- configuracion_tienda
DROP POLICY IF EXISTS "configuracion_tienda_public_select" ON public.configuracion_tienda;
DROP POLICY IF EXISTS "configuracion_tienda_admin_all" ON public.configuracion_tienda;

CREATE POLICY "configuracion_tienda_public_select"
  ON public.configuracion_tienda FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "configuracion_tienda_admin_all"
  ON public.configuracion_tienda FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- tienda_config
DROP POLICY IF EXISTS "Admin control tienda_config" ON public.tienda_config;
DROP POLICY IF EXISTS "Lectura publica config" ON public.tienda_config;
DROP POLICY IF EXISTS "tienda_config_public_select" ON public.tienda_config;
DROP POLICY IF EXISTS "tienda_config_admin_all" ON public.tienda_config;

CREATE POLICY "tienda_config_public_select"
  ON public.tienda_config FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "tienda_config_admin_all"
  ON public.tienda_config FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- puntos_entrega
DROP POLICY IF EXISTS "Admin control puntos_entrega" ON public.puntos_entrega;
DROP POLICY IF EXISTS "Lectura publica puntos activos" ON public.puntos_entrega;
DROP POLICY IF EXISTS "puntos_entrega_public_select" ON public.puntos_entrega;
DROP POLICY IF EXISTS "puntos_entrega_admin_all" ON public.puntos_entrega;

CREATE POLICY "puntos_entrega_public_select"
  ON public.puntos_entrega FOR SELECT
  TO anon, authenticated
  USING (activo = true);

CREATE POLICY "puntos_entrega_admin_all"
  ON public.puntos_entrega FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- cuentas_bancarias (antes: FOR ALL TO public USING (true))
DROP POLICY IF EXISTS "cuentas_all" ON public.cuentas_bancarias;
DROP POLICY IF EXISTS "cuentas_bancarias_public_select" ON public.cuentas_bancarias;
DROP POLICY IF EXISTS "cuentas_bancarias_admin_all" ON public.cuentas_bancarias;

CREATE POLICY "cuentas_bancarias_public_select"
  ON public.cuentas_bancarias FOR SELECT
  TO anon, authenticated
  USING (activo = true);

CREATE POLICY "cuentas_bancarias_admin_all"
  ON public.cuentas_bancarias FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- canales_contacto (antes: FOR ALL TO public USING (true))
DROP POLICY IF EXISTS "canales_all" ON public.canales_contacto;
DROP POLICY IF EXISTS "canales_contacto_public_select" ON public.canales_contacto;
DROP POLICY IF EXISTS "canales_contacto_admin_all" ON public.canales_contacto;

CREATE POLICY "canales_contacto_public_select"
  ON public.canales_contacto FOR SELECT
  TO anon, authenticated
  USING (activo = true);

CREATE POLICY "canales_contacto_admin_all"
  ON public.canales_contacto FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- perfiles_admin
DROP POLICY IF EXISTS "perfiles_admin_own_select" ON public.perfiles_admin;
DROP POLICY IF EXISTS "perfiles_admin_admin_all" ON public.perfiles_admin;

CREATE POLICY "perfiles_admin_own_select"
  ON public.perfiles_admin FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = id OR public.is_admin());

CREATE POLICY "perfiles_admin_admin_all"
  ON public.perfiles_admin FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- admin_perfiles
DROP POLICY IF EXISTS "Admin control admin_perfiles" ON public.admin_perfiles;
DROP POLICY IF EXISTS "admin_perfiles_admin_all" ON public.admin_perfiles;

CREATE POLICY "admin_perfiles_admin_all"
  ON public.admin_perfiles FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ordenes (elimina SELECT público de PII!)
DROP POLICY IF EXISTS "Admin control ordenes" ON public.ordenes;
DROP POLICY IF EXISTS "Creacion publica ordenes" ON public.ordenes;
DROP POLICY IF EXISTS "Lectura publica ordenes" ON public.ordenes;
DROP POLICY IF EXISTS "ordenes_public_insert" ON public.ordenes;
DROP POLICY IF EXISTS "ordenes_admin_all" ON public.ordenes;

CREATE POLICY "ordenes_public_insert"
  ON public.ordenes FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    length(trim(cliente_nombre)) >= 2
    AND length(trim(cliente_telefono)) >= 6
    AND total_usd >= 0
  );

CREATE POLICY "ordenes_admin_all"
  ON public.ordenes FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- pedidos (legacy: antes tenía RLS ON sin políticas)
DROP POLICY IF EXISTS "pedidos_public_insert" ON public.pedidos;
DROP POLICY IF EXISTS "pedidos_admin_all" ON public.pedidos;

CREATE POLICY "pedidos_public_insert"
  ON public.pedidos FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    length(trim(cliente_nombre)) >= 2
    AND length(trim(cliente_telefono)) >= 6
    AND monto_total_usd >= 0
  );

CREATE POLICY "pedidos_admin_all"
  ON public.pedidos FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- pedido_items
DROP POLICY IF EXISTS "pedido_items_public_insert" ON public.pedido_items;
DROP POLICY IF EXISTS "pedido_items_admin_all" ON public.pedido_items;

CREATE POLICY "pedido_items_public_insert"
  ON public.pedido_items FOR INSERT
  TO anon, authenticated
  WITH CHECK (cantidad > 0 AND precio_unitario_usd >= 0);

CREATE POLICY "pedido_items_admin_all"
  ON public.pedido_items FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- mensajes_chat (legacy)
DROP POLICY IF EXISTS "mensajes_chat_admin_all" ON public.mensajes_chat;
DROP POLICY IF EXISTS "mensajes_chat_client_insert" ON public.mensajes_chat;

CREATE POLICY "mensajes_chat_admin_all"
  ON public.mensajes_chat FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "mensajes_chat_client_insert"
  ON public.mensajes_chat FOR INSERT
  TO anon, authenticated
  WITH CHECK (remitente = 'cliente');

-- chat_mensajes
DROP POLICY IF EXISTS "Chat admins completo" ON public.chat_mensajes;
DROP POLICY IF EXISTS "Chat cliente P2P" ON public.chat_mensajes;
DROP POLICY IF EXISTS "chat_mensajes_admin_all" ON public.chat_mensajes;
DROP POLICY IF EXISTS "chat_mensajes_client_insert" ON public.chat_mensajes;

CREATE POLICY "chat_mensajes_admin_all"
  ON public.chat_mensajes FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "chat_mensajes_client_insert"
  ON public.chat_mensajes FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    canal_tipo = 'cliente_p2p'
    AND emisor_tipo = 'cliente'
    AND orden_id IS NOT NULL
  );

-- finanzas_movimientos
DROP POLICY IF EXISTS "Admin control finanzas" ON public.finanzas_movimientos;
DROP POLICY IF EXISTS "finanzas_movimientos_admin_all" ON public.finanzas_movimientos;

CREATE POLICY "finanzas_movimientos_admin_all"
  ON public.finanzas_movimientos FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- auditoria_logs
DROP POLICY IF EXISTS "Admin insercion auditoria" ON public.auditoria_logs;
DROP POLICY IF EXISTS "Admin lectura auditoria" ON public.auditoria_logs;
DROP POLICY IF EXISTS "auditoria_logs_admin_select" ON public.auditoria_logs;
DROP POLICY IF EXISTS "auditoria_logs_admin_insert" ON public.auditoria_logs;

CREATE POLICY "auditoria_logs_admin_select"
  ON public.auditoria_logs FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE POLICY "auditoria_logs_admin_insert"
  ON public.auditoria_logs FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

-- 9. Storage: restringir bucket 'productos' y crear bucket privado 'comprobantes'
UPDATE storage.buckets
SET public = true,
    file_size_limit = 52428800,
    allowed_mime_types = ARRAY[
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/gif',
      'video/mp4',
      'video/webm'
    ]
WHERE id = 'productos';

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'comprobantes',
  'comprobantes',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

DROP POLICY IF EXISTS "Acceso público de lectura a productos" ON storage.objects;
DROP POLICY IF EXISTS "Permitir eliminación en bucket productos" ON storage.objects;
DROP POLICY IF EXISTS "Permitir subida a usuarios autenticados y pública" ON storage.objects;
DROP POLICY IF EXISTS "storage_productos_public_select" ON storage.objects;
DROP POLICY IF EXISTS "storage_productos_admin_insert" ON storage.objects;
DROP POLICY IF EXISTS "storage_productos_admin_update" ON storage.objects;
DROP POLICY IF EXISTS "storage_productos_admin_delete" ON storage.objects;
DROP POLICY IF EXISTS "storage_comprobantes_public_insert" ON storage.objects;
DROP POLICY IF EXISTS "storage_comprobantes_admin_select" ON storage.objects;
DROP POLICY IF EXISTS "storage_comprobantes_admin_delete" ON storage.objects;

CREATE POLICY "storage_productos_public_select"
  ON storage.objects FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'productos');

CREATE POLICY "storage_productos_admin_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'productos' AND public.is_admin());

CREATE POLICY "storage_productos_admin_update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'productos' AND public.is_admin())
  WITH CHECK (bucket_id = 'productos' AND public.is_admin());

CREATE POLICY "storage_productos_admin_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'productos' AND public.is_admin());

CREATE POLICY "storage_comprobantes_public_insert"
  ON storage.objects FOR INSERT
  TO anon, authenticated
  WITH CHECK (bucket_id = 'comprobantes');

CREATE POLICY "storage_comprobantes_admin_select"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'comprobantes' AND public.is_admin());

CREATE POLICY "storage_comprobantes_admin_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'comprobantes' AND public.is_admin());

-- 10. Realtime publication completa para sincronización instantánea
DO $$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'productos',
    'categorias',
    'configuracion_tienda',
    'tienda_config',
    'ordenes',
    'pedidos',
    'puntos_entrega',
    'cuentas_bancarias',
    'canales_contacto',
    'chat_mensajes',
    'finanzas_movimientos'
  ]
  LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END;
  END LOOP;
END;
$$;
