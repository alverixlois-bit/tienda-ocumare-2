-- Migración: Configuración dinámica de Vista Catálogo en tiempo real
ALTER TABLE public.configuracion_tienda
  ADD COLUMN IF NOT EXISTS vista_catalogo_config jsonb,
  ADD COLUMN IF NOT EXISTS vista_catalogo_borrador jsonb,
  ADD COLUMN IF NOT EXISTS vista_catalogo_historial jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS config_version integer NOT NULL DEFAULT 1;

-- Asegurar que updated_at se actualice automáticamente al modificar configuracion_tienda
DROP TRIGGER IF EXISTS tr_configuracion_tienda_updated_at ON public.configuracion_tienda;
CREATE TRIGGER tr_configuracion_tienda_updated_at
  BEFORE UPDATE ON public.configuracion_tienda
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();
