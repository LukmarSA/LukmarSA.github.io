-- =====================================================================
-- 015 — SSID de los equipos, puertos de los switches y eliminar tipos
--       (v22)
-- =====================================================================
--
-- Lo pidió y lo decidió la persona el 7-oct (3.24, 3.25 y 3.26).
--
-- Qué cambia
--   * tipos_equipo_red.lleva_ssid y tiene_puertos (boolean): si el tipo pide
--     los SSID y el número de puertos en el formulario del equipo. De
--     fábrica, el AP lleva SSID y el Switch tiene puertos; los demás tipos y
--     los nuevos, ninguno de los dos (se marcan en «Redes y tipos»).
--   * equipos_radioenlace.ssids (text[]): los SSID que emite el equipo, de 0
--     a 8, cada uno de 1 a 32 bytes, sin espacios al principio ni al final y
--     sin repetir. Vacío = ninguno.
--   * equipos_radioenlace.puertos (smallint, nulo): cuántos puertos tiene
--     (1 a 512). NULL = no se sabe.
--   * equipos_radioenlace.puerto_servidor (smallint, nulo): el puerto de su
--     servidor al que se conecta (1 a 512). Sin servidor no hay puerto (la
--     base lo borra). No puede pasar del número de puertos del servidor, dos
--     equipos no usan el mismo puerto del mismo servidor y a un servidor no
--     se le bajan los puertos por debajo de uno en uso (23514 y 23505).
--   * Eliminar un tipo de equipo deja a sus equipos sin tipo: la FK pasa a
--     ON DELETE SET NULL (antes la base no dejaba borrar un tipo en uso) y
--     los nombres se recalculan al borrarlo. Nada se borra en cascada. Un
--     tipo de ubicación en uso sigue sin poder borrarse: sus ubicaciones
--     pasan antes a otro tipo.
--   * eliminar_tipo_equipo(p_valor, p_pasar_a) y eliminar_tipo_ubicacion(
--     p_valor, p_pasar_a): solo el administrador. Pasan lo que usa el tipo
--     al tipo p_pasar_a (los equipos, con p_pasar_a NULL, quedan sin tipo) y
--     lo borran, todo junto. Torre, PtP (ptp), Estación (estacion) y Cámara
--     (camara) no se eliminan: las cifras del panel los usan. Devuelven
--     cuántos equipos o ubicaciones pasaron (o quedaron sin tipo).
--
-- Escribe solo los valores de fábrica de las dos columnas nuevas de los
-- tipos (AP y Switch). No toca los equipos, las ubicaciones ni los nombres.
-- Las reglas de acceso (RLS), los GRANT de las tablas y la auditoría siguen
-- como estaban.
--
-- Se niega si falta la 014 o si ya fue aplicada. Sin esta migración la app
-- (v22) funciona como la v21: sin SSID ni puertos, y solo se pueden
-- eliminar los tipos que nada usa.
--
-- Cómo correrla: pegar TODO el archivo en el SQL Editor de Supabase y
-- ejecutar. Va en una sola transacción: si algo falla, no queda nada a medias.
-- =====================================================================

BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'equipos_radioenlace' AND column_name = 'modo_red') THEN
    RAISE EXCEPTION 'Falta la migración 014 (equipos_radioenlace.modo_red no existe).';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = 'public' AND table_name = 'equipos_radioenlace' AND column_name = 'ssids') THEN
    RAISE EXCEPTION 'La migración 015 ya fue aplicada (equipos_radioenlace.ssids existe).';
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- 1. Los tipos: si llevan SSID y si tienen puertos
-- ---------------------------------------------------------------------
ALTER TABLE public.tipos_equipo_red
  ADD COLUMN lleva_ssid boolean NOT NULL DEFAULT false,
  ADD COLUMN tiene_puertos boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.tipos_equipo_red.lleva_ssid IS 'El tipo pide los SSID (las redes WiFi que emite) en el formulario del equipo (migración 015).';
COMMENT ON COLUMN public.tipos_equipo_red.tiene_puertos IS 'El tipo pide el número de puertos en el formulario del equipo, y lo que cuelga de él, el puerto al que se conecta (migración 015).';

UPDATE public.tipos_equipo_red SET lleva_ssid = true WHERE valor = 'ap';
UPDATE public.tipos_equipo_red SET tiene_puertos = true WHERE valor = 'switch';

-- ---------------------------------------------------------------------
-- 2. Los SSID de cada equipo
-- ---------------------------------------------------------------------
CREATE FUNCTION public.f_ssids_validos(p text[])
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT p IS NOT NULL
     AND cardinality(p) <= 8
     AND (cardinality(p) = 0 OR array_ndims(p) = 1)
     AND NOT EXISTS (SELECT 1 FROM unnest(p) AS s(x) WHERE x IS NULL OR x = '' OR octet_length(x) > 32 OR x <> btrim(x))
     AND (SELECT count(DISTINCT x) FROM unnest(p) AS s(x)) = cardinality(p)
$$;
COMMENT ON FUNCTION public.f_ssids_validos(text[]) IS 'Regla de equipos_radioenlace.ssids: de 0 a 8, de 1 a 32 bytes, sin espacios al principio ni al final y sin repetir (migración 015).';

ALTER TABLE public.equipos_radioenlace
  ADD COLUMN ssids text[] NOT NULL DEFAULT '{}'
    CONSTRAINT equipos_radioenlace_ssids_validos CHECK (public.f_ssids_validos(ssids)),
  ADD COLUMN puertos smallint
    CONSTRAINT equipos_radioenlace_puertos_validos CHECK (puertos IS NULL OR puertos BETWEEN 1 AND 512),
  ADD COLUMN puerto_servidor smallint
    CONSTRAINT equipos_radioenlace_puerto_servidor_valido CHECK (puerto_servidor IS NULL OR puerto_servidor BETWEEN 1 AND 512);
COMMENT ON COLUMN public.equipos_radioenlace.ssids IS 'SSID que emite el equipo (de 0 a 8). Vacío = ninguno (migración 015).';
COMMENT ON COLUMN public.equipos_radioenlace.puertos IS 'Número de puertos del equipo (1 a 512). NULL = no se sabe (migración 015).';
COMMENT ON COLUMN public.equipos_radioenlace.puerto_servidor IS 'Puerto de su servidor al que se conecta (1 a 512). Sin servidor, NULL. Único por servidor (migración 015).';

-- ---------------------------------------------------------------------
-- 3. Los puertos: uno por equipo en cada servidor, dentro de los que tiene
-- ---------------------------------------------------------------------
CREATE UNIQUE INDEX equipos_radioenlace_puerto_unico ON public.equipos_radioenlace (servidor_id, puerto_servidor)
  WHERE puerto_servidor IS NOT NULL;

CREATE FUNCTION public.f_equipos_radioenlace_puertos()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_max    smallint;
  v_nombre text;
  v_usado  integer;
BEGIN
  -- Sin servidor no hay puerto.
  IF NEW.servidor_id IS NULL THEN
    NEW.puerto_servidor := NULL;
  END IF;
  -- El puerto tiene que existir en el servidor (si se sabe cuántos tiene).
  IF NEW.puerto_servidor IS NOT NULL THEN
    SELECT s.puertos, s.nombre INTO v_max, v_nombre FROM public.equipos_radioenlace s WHERE s.id = NEW.servidor_id;
    IF v_max IS NOT NULL AND NEW.puerto_servidor > v_max THEN
      RAISE EXCEPTION 'equipos_radioenlace_puerto_fuera: «%» tiene % puertos: no hay puerto %.', v_nombre, v_max, NEW.puerto_servidor
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  -- A un servidor no se le bajan los puertos por debajo de uno en uso.
  IF TG_OP = 'UPDATE' AND NEW.puertos IS NOT NULL AND NEW.puertos IS DISTINCT FROM OLD.puertos THEN
    SELECT max(c.puerto_servidor) INTO v_usado FROM public.equipos_radioenlace c WHERE c.servidor_id = NEW.id;
    IF v_usado > NEW.puertos THEN
      RAISE EXCEPTION 'equipos_radioenlace_puertos_en_uso: en «%» se usa el puerto %: no puede quedar con % puertos.', NEW.nombre, v_usado, NEW.puertos
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_equipos_radioenlace_puertos
  BEFORE INSERT OR UPDATE OF servidor_id, puerto_servidor, puertos ON public.equipos_radioenlace
  FOR EACH ROW EXECUTE FUNCTION public.f_equipos_radioenlace_puertos();

-- ---------------------------------------------------------------------
-- 4. Eliminar un tipo de equipo deja a sus equipos sin tipo (nunca en
--    cascada) y pone sus nombres al día. Al borrar el tipo, la FK deja
--    tipo_equipo en NULL desde un trigger interno, un nivel más adentro,
--    donde el recálculo no corre: por eso se engancha también al DELETE del
--    tipo, que termina después (como con las redes en la 010).
-- ---------------------------------------------------------------------
ALTER TABLE public.equipos_radioenlace
  DROP CONSTRAINT equipos_radioenlace_tipo_fk,
  ADD CONSTRAINT equipos_radioenlace_tipo_fk FOREIGN KEY (tipo_equipo) REFERENCES public.tipos_equipo_red(valor) ON UPDATE CASCADE ON DELETE SET NULL;

DROP TRIGGER trg_tipos_equipo_red_nombres_al_dia ON public.tipos_equipo_red;
CREATE TRIGGER trg_tipos_equipo_red_nombres_al_dia
  AFTER UPDATE OF valor, etiqueta, genero OR DELETE ON public.tipos_equipo_red
  FOR EACH STATEMENT EXECUTE FUNCTION public.f_nombres_equipos_al_dia();

-- ---------------------------------------------------------------------
-- 5. Eliminar un tipo desde la app: pasar lo que lo usa a otro tipo (o, los
--    equipos, dejarlos sin tipo) y borrarlo, en una sola transacción. Corren
--    con los permisos de quien las llama (RLS): solo el administrador.
-- ---------------------------------------------------------------------
CREATE FUNCTION public.eliminar_tipo_equipo(p_valor text, p_pasar_a text DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_etq text;
  v_n   integer;
BEGIN
  IF NOT public.es_admin() THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Solo el administrador puede eliminar tipos de equipo.';
  END IF;
  SELECT t.etiqueta INTO v_etq FROM public.tipos_equipo_red t WHERE t.valor = p_valor FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Ese tipo de equipo ya no existe. Recarga el mapa.';
  END IF;
  IF p_valor IN ('ptp', 'estacion', 'camara') THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = format('«%s» no se puede eliminar: lo usan las cifras del panel.', v_etq);
  END IF;
  IF p_pasar_a IS NOT NULL THEN
    IF p_pasar_a = p_valor OR NOT EXISTS (SELECT 1 FROM public.tipos_equipo_red t WHERE t.valor = p_pasar_a) THEN
      RAISE EXCEPTION USING ERRCODE = '23503', MESSAGE = 'Elige otro tipo de equipo que exista para pasar sus equipos.';
    END IF;
    UPDATE public.equipos_radioenlace SET tipo_equipo = p_pasar_a WHERE tipo_equipo = p_valor;
    GET DIAGNOSTICS v_n = ROW_COUNT;
  ELSE
    SELECT count(*) INTO v_n FROM public.equipos_radioenlace e WHERE e.tipo_equipo = p_valor;
  END IF;
  -- Lo que quede de este tipo pasa a «sin tipo» (FK ON DELETE SET NULL).
  DELETE FROM public.tipos_equipo_red WHERE valor = p_valor;
  RETURN v_n;
END $$;
COMMENT ON FUNCTION public.eliminar_tipo_equipo(text, text) IS 'Elimina un tipo de equipo de red: sus equipos pasan a p_pasar_a o, si es NULL, quedan sin tipo. Solo el administrador; no PtP, Estación ni Cámara. Devuelve cuántos equipos tenía (migración 015).';
REVOKE ALL ON FUNCTION public.eliminar_tipo_equipo(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.eliminar_tipo_equipo(text, text) TO authenticated;

CREATE FUNCTION public.eliminar_tipo_ubicacion(p_valor text, p_pasar_a text DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_etq text;
  v_n   integer;
BEGIN
  IF NOT public.es_admin() THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Solo el administrador puede eliminar tipos de ubicación.';
  END IF;
  SELECT t.etiqueta INTO v_etq FROM public.tipos_ubicacion t WHERE t.valor = p_valor FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Ese tipo de ubicación ya no existe. Recarga la página.';
  END IF;
  IF p_valor = 'torre' THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = format('«%s» no se puede eliminar: las cifras del panel cuentan las torres.', v_etq);
  END IF;
  SELECT count(*) INTO v_n FROM public.ubicaciones u WHERE u.tipo = p_valor;
  IF v_n > 0 THEN
    IF p_pasar_a IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = '23503', MESSAGE = format('%s de tipo «%s»: elige a qué tipo pasarlas.', CASE WHEN v_n = 1 THEN 'Hay 1 ubicación' ELSE format('Hay %s ubicaciones', v_n) END, v_etq);
    END IF;
    IF p_pasar_a = p_valor OR NOT EXISTS (SELECT 1 FROM public.tipos_ubicacion t WHERE t.valor = p_pasar_a) THEN
      RAISE EXCEPTION USING ERRCODE = '23503', MESSAGE = 'Elige otro tipo de ubicación que exista para pasar sus ubicaciones.';
    END IF;
    UPDATE public.ubicaciones SET tipo = p_pasar_a WHERE tipo = p_valor;
  END IF;
  DELETE FROM public.tipos_ubicacion WHERE valor = p_valor;
  RETURN v_n;
END $$;
COMMENT ON FUNCTION public.eliminar_tipo_ubicacion(text, text) IS 'Elimina un tipo de ubicación: sus ubicaciones pasan antes a p_pasar_a (obligatorio si las tiene). Solo el administrador; no Torre. Devuelve cuántas pasaron (migración 015).';
REVOKE ALL ON FUNCTION public.eliminar_tipo_ubicacion(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.eliminar_tipo_ubicacion(text, text) TO authenticated;

COMMIT;
