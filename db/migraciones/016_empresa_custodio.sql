-- =====================================================================
-- 016 — La empresa del custodio en el cambio de custodio y en las bajas
--       (v22)
-- =====================================================================
--
-- Lo pidió la persona el 14-dic: la columna historial_custodia.
-- empresa_custodio ya la había creado ella en la base real, con la regla
-- Lukmar, EQ Soluciones o Provexpo (y vacía = sin indicar).
--
-- Qué cambia
--   * historial_custodia.empresa_custodio (text, nulo) y su regla: se crean
--     solo si no existen (en la base real ya están; en una base nueva, no).
--   * f_cambiar_custodio recibe un parámetro más al final,
--     p_empresa_custodio (por defecto NULL), y lo guarda en el tramo nuevo.
--     Un texto vacío o con solo espacios se guarda como NULL. Se borra la
--     versión de 9 parámetros y se crea la de 10, en la misma transacción,
--     para que no queden dos (sobrecarga). Quien la llame sin la empresa
--     (la app v21) sigue funcionando: el tramo queda sin empresa.
--   * f_dar_baja guarda la empresa de cada tramo en la copia, y
--     f_restaurar_baja la devuelve. Misma firma: CREATE OR REPLACE conserva
--     dueño y permisos. Los cambios están marcados «016».
--
-- No toca los datos: los tramos que ya tienen empresa la conservan. Las
-- reglas de acceso (RLS), los GRANT de las tablas y la auditoría siguen como
-- estaban. f_cambiar_custodio queda con el mismo permiso que tenía (la puede
-- llamar cualquiera con sesión; la RLS de historial_custodia decide).
--
-- Se niega si ya fue aplicada, si falta la 012 o si alguna de las tres
-- funciones no es la esperada (las de la 004 y la 012). No depende de la
-- 015: se puede aplicar antes o después. Sin esta migración, la app (v22)
-- guarda la empresa en un segundo paso, justo después del cambio, y las
-- bajas la pierden al restaurar.
--
-- Cómo correrla: pegar TODO el archivo en el SQL Editor de Supabase y
-- ejecutar. Va en una sola transacción: si algo falla, no queda nada a medias.
-- =====================================================================

BEGIN;

DO $$
BEGIN
  IF to_regprocedure('public.f_cambiar_custodio(integer, text, text, text, date, text, text, text, text, text)') IS NOT NULL THEN
    RAISE EXCEPTION 'La migración 016 ya fue aplicada (f_cambiar_custodio ya recibe p_empresa_custodio).';
  END IF;
  IF to_regclass('public.campos_activo') IS NULL THEN
    RAISE EXCEPTION 'Falta la migración 012 (public.campos_activo no existe).';
  END IF;
  -- Las tres funciones se reemplazan: tienen que ser las de la 004 y la 012.
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid = to_regprocedure('public.f_cambiar_custodio(integer, text, text, text, date, text, text, text, text)')) IS DISTINCT FROM '66dbceee75e179ce1d590c0e17f61dc6'
     OR (SELECT md5(prosrc) FROM pg_proc WHERE oid = to_regprocedure('public.f_dar_baja(integer, text)')) IS DISTINCT FROM '4f366d5068fe8c6efbc4bfa8ba3b57b7'
     OR (SELECT md5(prosrc) FROM pg_proc WHERE oid = to_regprocedure('public.f_restaurar_baja(bigint)')) IS DISTINCT FROM '72c1b5ab7b50d3de53facdde34536d6c' THEN
    RAISE EXCEPTION 'f_cambiar_custodio, f_dar_baja o f_restaurar_baja no son las esperadas (las de la 004 y la 012): revisa sus definiciones antes de aplicar la 016.';
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- 1. La columna y su regla, solo si faltan (en la base real ya están)
-- ---------------------------------------------------------------------
ALTER TABLE public.historial_custodia ADD COLUMN IF NOT EXISTS empresa_custodio text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'public.historial_custodia'::regclass AND contype = 'c'
                    AND pg_get_constraintdef(oid) LIKE '%empresa_custodio%') THEN
    ALTER TABLE public.historial_custodia ADD CONSTRAINT historial_custodia_empresa_custodio_check
      CHECK (empresa_custodio = ANY (ARRAY['Lukmar'::text, 'EQ Soluciones'::text, 'Provexpo'::text]));
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- 2. f_cambiar_custodio con la empresa (la de la 004 más «016»)
-- ---------------------------------------------------------------------
DROP FUNCTION public.f_cambiar_custodio(integer, text, text, text, date, text, text, text, text);

CREATE FUNCTION public.f_cambiar_custodio(p_activo_id integer, p_tipo_custodio text, p_nombre text, p_cargo text, p_fecha date, p_tipo_devolucion text, p_observacion_entrega text, p_tipo_entrega text DEFAULT NULL::text, p_observacion_devolucion text DEFAULT NULL::text, p_empresa_custodio text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
AS $function$ declare v_fecha date := coalesce(p_fecha, (now() AT TIME ZONE 'America/Guayaquil')::date); v_min_orden int; begin update public.historial_custodia set hasta = v_fecha, tipo_devolucion = coalesce(p_tipo_devolucion, tipo_devolucion), observacion_devolucion = coalesce(p_observacion_devolucion, observacion_devolucion) where activo_id = p_activo_id and hasta is null; select coalesce(min(orden), 1) - 1 into v_min_orden from public.historial_custodia where activo_id = p_activo_id;
  -- «016» la empresa del custodio (vacía = sin indicar)
  insert into public.historial_custodia (activo_id, orden, tipo_custodio, nombre, cargo, desde, hasta, observacion_entrega, tipo_entrega, empresa_custodio) values (p_activo_id, v_min_orden, p_tipo_custodio, p_nombre, p_cargo, v_fecha, null, p_observacion_entrega, p_tipo_entrega, nullif(btrim(p_empresa_custodio), '')); end; $function$;

-- El mismo permiso que tenía la de 9 parámetros (el de fábrica de Postgres).
GRANT EXECUTE ON FUNCTION public.f_cambiar_custodio(integer, text, text, text, date, text, text, text, text, text) TO PUBLIC;

-- ---------------------------------------------------------------------
-- 3. Baja / restauración: la copia lleva también la empresa de cada tramo
--    (las de la 012 más «016»)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.f_dar_baja(p_activo_id integer, p_motivo text)
 RETURNS void
 LANGUAGE plpgsql
AS $function$ declare v_snapshot jsonb; begin select jsonb_build_object( 'id', a.id, 'propiedad', a.propiedad, 'tipo', a.tipo, 'marca', a.marca, 'modelo', a.modelo, 'serie', a.serie, 'nombre_dispositivo', a.nombre_dispositivo, 'mac_wifi', a.mac_wifi, 'mac_ethernet', a.mac_ethernet, 'sistema_operativo', a.sistema_operativo, 'ram_gb', a.ram_gb, 'disco_gb', a.disco_gb, 'procesador', a.procesador, 'proveedor', a.proveedor, 'fecha_adquisicion', a.fecha_adquisicion, 'celular_gmail', a.celular_gmail, 'celular_password', a.celular_password, 'trazabilidad', a.trazabilidad, 'estado', a.estado, 'valor_compra', a.valor_compra, 'vida_util_anios', a.vida_util_anios, 'color', a.color, 'longitud_m', a.longitud_m, 'fotos', a.fotos, 'historial_custodia', coalesce(( select jsonb_agg(jsonb_build_object('orden', h.orden, 'tipo_custodio', h.tipo_custodio, 'nombre', h.nombre, 'cargo', h.cargo, 'desde', h.desde, 'hasta', h.hasta, 'tipo_devolucion', h.tipo_devolucion, 'tipo_entrega', h.tipo_entrega, 'observacion_entrega', h.observacion_entrega, 'observacion_devolucion', h.observacion_devolucion
  -- «016» la empresa del custodio de cada tramo
  , 'empresa_custodio', h.empresa_custodio) order by h.orden) from public.historial_custodia h where h.activo_id = a.id), '[]'::jsonb)
  -- «002» historial de ubicación en el snapshot (con el nombre, por si la ubicación se borra después)
  , 'historial_ubicacion', coalesce(( select jsonb_agg(jsonb_build_object('ubicacion_id', hu.ubicacion_id, 'ubicacion', u.nombre, 'desde', hu.desde, 'hasta', hu.hasta, 'notas', hu.notas, 'registrado_por', hu.registrado_por) order by hu.desde, hu.id) from public.historial_ubicacion hu left join public.ubicaciones u on u.id = hu.ubicacion_id where hu.activo_id = a.id), '[]'::jsonb)
  -- «012» valores de los campos nuevos
  , 'personalizados', coalesce(a.personalizados, '{}'::jsonb)
  ) into v_snapshot from public.activos a where a.id = p_activo_id; if v_snapshot is null then raise exception 'Activo % no encontrado', p_activo_id; end if; insert into public.bajas (activo, motivo, dado_de_baja_por) values (v_snapshot, p_motivo, auth.uid()); delete from public.activos where id = p_activo_id; end; $function$;

CREATE OR REPLACE FUNCTION public.f_restaurar_baja(p_baja_id bigint)
 RETURNS integer
 LANGUAGE plpgsql
AS $function$ declare v_activo jsonb; v_nuevo_id integer; begin select activo into v_activo from public.bajas where id = p_baja_id; if v_activo is null then raise exception 'Baja % no encontrada', p_baja_id; end if;
  -- «012» los valores de los campos nuevos vuelven tal cual (no se revalidan)
  perform set_config('lukmar.restaurando_baja', 'si', true);
  insert into public.activos (propiedad, tipo, marca, modelo, serie, nombre_dispositivo, mac_wifi, mac_ethernet, sistema_operativo, ram_gb, disco_gb, procesador, proveedor, fecha_adquisicion, celular_gmail, celular_password, trazabilidad, estado, valor_compra, vida_util_anios, color, longitud_m, fotos, personalizados) values (case when v_activo->>'propiedad' = 'propio' then coalesce(v_activo->>'empresa', 'lukmar') else v_activo->>'propiedad' end, v_activo->>'tipo', v_activo->>'marca', v_activo->>'modelo', v_activo->>'serie', v_activo->>'nombre_dispositivo', v_activo->>'mac_wifi', v_activo->>'mac_ethernet', v_activo->>'sistema_operativo', (v_activo->>'ram_gb')::numeric, (v_activo->>'disco_gb')::numeric, v_activo->>'procesador', v_activo->>'proveedor', (v_activo->>'fecha_adquisicion')::date, v_activo->>'celular_gmail', v_activo->>'celular_password', coalesce(v_activo->'trazabilidad', 'null'::jsonb), coalesce(v_activo->>'estado', 'uso'), (v_activo->>'valor_compra')::numeric, (v_activo->>'vida_util_anios')::numeric, v_activo->>'color', (v_activo->>'longitud_m')::numeric, case when jsonb_typeof(v_activo->'fotos') = 'array' then (select array_agg(x) from jsonb_array_elements_text(v_activo->'fotos') x) else array[]::text[] end, case when jsonb_typeof(v_activo->'personalizados') = 'object' then v_activo->'personalizados' else '{}'::jsonb end ) returning id into v_nuevo_id;
  perform set_config('lukmar.restaurando_baja', '', true);
  -- «016» con la empresa del custodio de cada tramo (las bajas de antes no la traen: queda vacía)
  insert into public.historial_custodia (activo_id, orden, tipo_custodio, nombre, cargo, desde, hasta, tipo_devolucion, tipo_entrega, observacion_entrega, observacion_devolucion, empresa_custodio) select v_nuevo_id, (t->>'orden')::int, t->>'tipo_custodio', t->>'nombre', t->>'cargo', (t->>'desde')::date, (t->>'hasta')::date, t->>'tipo_devolucion', t->>'tipo_entrega', t->>'observacion_entrega', coalesce(t->>'observacion_devolucion', t->>'observacion'), t->>'empresa_custodio' from jsonb_array_elements(coalesce(v_activo->'historial_custodia', '[]'::jsonb)) as t;
  -- «002» reinsertar el historial de ubicación con el id nuevo (se omiten tramos de ubicaciones que ya no existen)
  insert into public.historial_ubicacion (activo_id, ubicacion_id, desde, hasta, notas, registrado_por) select v_nuevo_id, (t->>'ubicacion_id')::bigint, (t->>'desde')::date, (t->>'hasta')::date, t->>'notas', (t->>'registrado_por')::uuid from jsonb_array_elements(coalesce(v_activo->'historial_ubicacion', '[]'::jsonb)) as t where exists (select 1 from public.ubicaciones u where u.id = (t->>'ubicacion_id')::bigint);
  delete from public.bajas where id = p_baja_id; return v_nuevo_id; end; $function$;

COMMIT;
