-- =========================================================
-- Vivero Bosque Vivo — esquema de base de datos (Supabase)
-- Ejecutar completo en: Supabase > SQL Editor > New query
-- =========================================================

-- 1) Administradores del panel
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email   text not null,
  creado  timestamptz not null default now()
);
alter table public.admins enable row level security;

-- ¿El usuario conectado es administrador?
create or replace function public.es_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;
revoke all on function public.es_admin() from public;
grant execute on function public.es_admin() to anon, authenticated;

drop policy if exists "admins se ven a sí mismos" on public.admins;
create policy "admins se ven a sí mismos" on public.admins
  for select to authenticated using (user_id = auth.uid());

-- 2) Especies del catálogo
create table if not exists public.especies (
  id                  bigint generated always as identity primary key,
  slug                text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  nombre              text not null check (char_length(nombre) between 1 and 120),
  nombre_alt          text not null default '',
  cientifico          text not null default '',
  tipo                text not null default 'Árbol' check (tipo in ('Árbol', 'Arbusto', 'Helecho', 'Otra')),
  estado_conservacion text not null default '',
  destacada           boolean not null default false,
  disponible          boolean not null default false,
  precio              integer check (precio is null or precio >= 0),
  descripcion         text not null default '',
  luz                 text not null default '',
  riego               text not null default '',
  sustrato            text not null default '',
  manejo              text not null default '',
  clima               text not null default '',
  usos                text[] not null default '{}',
  medicinal           boolean not null default false,
  preparacion         text not null default '',
  precaucion          text not null default '',
  foto                text,
  orden               integer not null default 100,
  creado              timestamptz not null default now(),
  actualizado         timestamptz not null default now()
);
alter table public.especies enable row level security;

drop policy if exists "catálogo público" on public.especies;
create policy "catálogo público" on public.especies
  for select to anon, authenticated using (true);
drop policy if exists "admins crean especies" on public.especies;
create policy "admins crean especies" on public.especies
  for insert to authenticated with check (public.es_admin());
drop policy if exists "admins editan especies" on public.especies;
create policy "admins editan especies" on public.especies
  for update to authenticated using (public.es_admin()) with check (public.es_admin());
drop policy if exists "admins borran especies" on public.especies;
create policy "admins borran especies" on public.especies
  for delete to authenticated using (public.es_admin());

-- 3) Ejemplares individuales (cada uno con su código QR)
create table if not exists public.ejemplares (
  codigo            text primary key check (codigo ~ '^BV-[0-9]{4,}$'),
  especie_slug      text not null references public.especies (slug) on update cascade on delete restrict,
  fecha_propagacion date,
  estado            text not null default 'En vivero' check (estado in ('En vivero', 'Vendido', 'Plantado', 'Reservado', 'Baja')),
  notas             text not null default '',     -- privado: solo administradores
  creado            timestamptz not null default now()
);
alter table public.ejemplares enable row level security;

-- El público solo puede leer columnas no sensibles (las notas quedan privadas)
revoke select on public.ejemplares from anon;
grant select (codigo, especie_slug, fecha_propagacion, estado) on public.ejemplares to anon;

drop policy if exists "ejemplares públicos" on public.ejemplares;
create policy "ejemplares públicos" on public.ejemplares
  for select to anon, authenticated using (true);
drop policy if exists "admins gestionan ejemplares" on public.ejemplares;
create policy "admins gestionan ejemplares" on public.ejemplares
  for all to authenticated using (public.es_admin()) with check (public.es_admin());

-- Siguiente código disponible (BV-0001, BV-0002, ...)
create or replace function public.siguiente_codigo()
returns text
language sql stable security definer
set search_path = public
as $$
  select 'BV-' || lpad((coalesce(max(substring(codigo from 4)::int), 0) + 1)::text, 4, '0')
  from public.ejemplares;
$$;
revoke all on function public.siguiente_codigo() from public;
grant execute on function public.siguiente_codigo() to authenticated;

-- Fecha de actualización automática
create or replace function public.tocar_actualizado()
returns trigger language plpgsql as $$
begin new.actualizado = now(); return new; end; $$;
drop trigger if exists especies_actualizado on public.especies;
create trigger especies_actualizado before update on public.especies
  for each row execute function public.tocar_actualizado();

-- 4) Fotos (Storage): lectura pública, escritura solo administradores
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "admins suben fotos" on storage.objects;
create policy "admins suben fotos" on storage.objects
  for insert to authenticated with check (bucket_id = 'fotos' and public.es_admin());
drop policy if exists "admins editan fotos" on storage.objects;
create policy "admins editan fotos" on storage.objects
  for update to authenticated using (bucket_id = 'fotos' and public.es_admin());
drop policy if exists "admins borran fotos" on storage.objects;
create policy "admins borran fotos" on storage.objects
  for delete to authenticated using (bucket_id = 'fotos' and public.es_admin());

-- =========================================================
-- 5) DESPUÉS de crear tu usuario en Authentication > Users,
--    conviértelo en administrador (cambia el correo):
--
-- insert into public.admins (user_id, email)
-- select id, email from auth.users where email = 'tu-correo@ejemplo.cl';
-- =========================================================
