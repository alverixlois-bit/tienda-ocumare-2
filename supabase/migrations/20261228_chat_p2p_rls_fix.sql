-- Permitir lectura pública controlada SOLO para mensajes P2P asociados a una orden (uuid conocido)
-- Nunca expone canal interno_admin (que sigue protegido por is_admin())
DROP POLICY IF EXISTS "chat_mensajes_public_p2p_select" ON public.chat_mensajes;
CREATE POLICY "chat_mensajes_public_p2p_select"
  ON public.chat_mensajes
  FOR SELECT
  TO anon, authenticated
  USING (
    canal_tipo = 'cliente_p2p'
    AND orden_id IS NOT NULL
  );

-- Asegurar que Realtime está activo en chat_mensajes y canales_contacto
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'chat_mensajes'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_mensajes;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'canales_contacto'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.canales_contacto;
  END IF;
END $$;
