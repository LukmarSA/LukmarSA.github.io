-- Migración 017 (aplicada en Supabase como 016_estado_en_vivo el 2026-12-15): estado en vivo de la red en el mapa.
-- Correr UNA vez en Supabase → SQL Editor, como administrador. Es idempotente: se puede volver a correr.
-- La app la detecta sola; sin ella, el mapa funciona igual que antes.

-- 1) Cómo se empareja cada equipo del inventario con lo que vigilan la sonda y Uptime Kuma.
alter table public.equipos_radioenlace add column if not exists ip text;
alter table public.equipos_radioenlace add column if not exists mac text;
alter table public.equipos_radioenlace add column if not exists clave_monitor text;
comment on column public.equipos_radioenlace.clave_monitor is 'Clave del monitor en el bot (grupo / nombre normalizado). Si está vacía se empareja por MAC y luego por IP.';

-- 2) Último estado de cada monitor y el historial de cambios.
create table if not exists public.estado_monitores (
  clave text primary key,
  nombre text not null,
  grupo text,
  rol text,                       -- alimentador, feedmon, raspberry, ap, ...
  estado text not null check (estado in ('UP','DOWN')),
  ip text,
  mac text,
  nota text,
  desde timestamptz not null default now(),        -- desde cuándo está en este estado
  actualizado_en timestamptz not null default now()
);
create table if not exists public.eventos_red (
  id bigint generated always as identity primary key,
  clave text not null,
  nombre text not null,
  grupo text,
  estado text not null check (estado in ('UP','DOWN')),
  ip text,
  mac text,
  ocurrido_en timestamptz not null default now()
);
create index if not exists eventos_red_ocurrido_idx on public.eventos_red (ocurrido_en desc);

-- 3) Token del bot: solo se guarda su hash; nadie lo puede leer desde la app.
create table if not exists public.estado_red_config (
  id int primary key default 1 check (id = 1),
  token_hash text not null
);
alter table public.estado_red_config enable row level security;
revoke all on public.estado_red_config from anon, authenticated;

-- 4) Lectura: quien tiene "Ver mapa" (o es administrador). Nadie escribe directo.
create or replace function public.puede_ver_mapa() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.perfiles p
    left join public.permisos x on x.rol = p.rol and x.accion = 'ver_mapa'
    where p.id = auth.uid() and (p.rol = 'administrador' or coalesce(x.permitido, false))
  );
$$;
alter table public.estado_monitores enable row level security;
alter table public.eventos_red enable row level security;
drop policy if exists estado_monitores_leer on public.estado_monitores;
create policy estado_monitores_leer on public.estado_monitores for select to authenticated using (public.puede_ver_mapa());
drop policy if exists eventos_red_leer on public.eventos_red;
create policy eventos_red_leer on public.eventos_red for select to authenticated using (public.puede_ver_mapa());
revoke insert, update, delete on public.estado_monitores, public.eventos_red from anon, authenticated;
grant select on public.estado_monitores, public.eventos_red to authenticated;

-- 5) La única puerta de escritura: el bot llama a esta función con su token.
create or replace function public.registrar_estado_monitor(
  p_token text, p_clave text, p_nombre text, p_grupo text, p_estado text,
  p_ip text default null, p_mac text default null, p_nota text default null, p_rol text default null
) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_hash text;
  v_prev text;
begin
  select token_hash into v_hash from public.estado_red_config where id = 1;
  if v_hash is null or encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') <> v_hash then
    raise exception 'no autorizado' using errcode = '42501';
  end if;
  if p_estado not in ('UP', 'DOWN') or coalesce(trim(p_clave), '') = '' then
    raise exception 'datos inválidos' using errcode = '22023';
  end if;
  select estado into v_prev from public.estado_monitores where clave = p_clave;
  insert into public.estado_monitores as e (clave, nombre, grupo, rol, estado, ip, mac, nota, desde, actualizado_en)
  values (p_clave, left(p_nombre, 200), left(p_grupo, 120), left(p_rol, 40), p_estado, left(p_ip, 45), upper(left(p_mac, 17)), left(p_nota, 300), now(), now())
  on conflict (clave) do update set
    nombre = excluded.nombre, grupo = excluded.grupo, rol = coalesce(excluded.rol, e.rol), estado = excluded.estado,
    ip = coalesce(excluded.ip, e.ip), mac = coalesce(excluded.mac, e.mac), nota = excluded.nota,
    desde = case when e.estado = excluded.estado then e.desde else now() end,
    actualizado_en = now();
  if v_prev is distinct from p_estado then
    insert into public.eventos_red (clave, nombre, grupo, estado, ip, mac)
    values (p_clave, left(p_nombre, 200), left(p_grupo, 120), p_estado, left(p_ip, 45), upper(left(p_mac, 17)));
    delete from public.eventos_red where ocurrido_en < now() - interval '30 days';
    return 'cambio';
  end if;
  return 'igual';
end;
$$;
revoke all on function public.registrar_estado_monitor(text, text, text, text, text, text, text, text, text) from public;
grant execute on function public.registrar_estado_monitor(text, text, text, text, text, text, text, text, text) to anon, authenticated;

-- 6) Tiempo real (el mapa se actualiza solo). Respeta las políticas de lectura de arriba.
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'estado_monitores') then
    alter publication supabase_realtime add table public.estado_monitores;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'eventos_red') then
    alter publication supabase_realtime add table public.eventos_red;
  end if;
end $$;

-- 7) Token del bot (hash SHA-256). El valor real lo tiene solo el bot.
insert into public.estado_red_config (id, token_hash) values (1, 'cd7a1c93c1ffd9781e2b31934ca938ee80fc742a4c645b7904ab375318f41653')
on conflict (id) do update set token_hash = excluded.token_hash;
