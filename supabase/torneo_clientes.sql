-- ══════════════════════════════════════════════════════════════════════
-- CLIENTES DEL TORNEO TEXAS HOLD'EM
--
-- Solo crea o actualiza cosas con nombre "torneo_...". No modifica, lee ni
-- borra ninguna otra tabla del proyecto. Se puede ejecutar de nuevo sin
-- perder clientes.
--
-- Cómo aplicarlo: Supabase → SQL Editor → pega todo → Run.
--   · Primera vez: cambia CAMBIAR_ESTA_CLAVE por una clave tuya de 8 o más
--     caracteres. Es la que pedirá el director para ver los clientes.
--   · Si ya tenías clave, no cambies nada: se conserva la actual.
-- No guardes en GitHub una copia de este archivo con tu clave escrita.
-- ══════════════════════════════════════════════════════════════════════

begin;

create table if not exists public.torneo_clientes (
    id             uuid primary key default gen_random_uuid(),
    nombres        text not null check (nombres = btrim(nombres) and nombres <> ''),
    telefono       text not null default '',
    nota           text not null default '',
    creado_en      timestamptz not null default now(),
    actualizado_en timestamptz not null default now()
);

-- La primera versión de la tabla tenía una sola columna "nombre"
do $$
begin
    if exists (select 1 from information_schema.columns
               where table_schema = 'public' and table_name = 'torneo_clientes' and column_name = 'nombre') then
        alter table public.torneo_clientes rename column nombre to nombres;
    end if;
end $$;

alter table public.torneo_clientes
    add column if not exists apellidos text not null default '',
    add column if not exists tipo_documento text not null default 'rut'
        check (tipo_documento in ('rut', 'pasaporte', 'extranjero')),
    add column if not exists documento text not null default '';

-- Puede haber dos personas con el mismo nombre; lo que no se repite es el documento
drop index if exists public.torneo_clientes_nombre;
create unique index if not exists torneo_clientes_documento
    on public.torneo_clientes (tipo_documento, documento) where documento <> '';

-- Guarda la huella de la clave, nunca la clave misma
create table if not exists public.torneo_acceso (
    id         boolean primary key default true check (id),
    clave_hash bytea not null
);

-- Con RLS activado y sin políticas, la llave pública no puede leer ni
-- escribir estas tablas directamente: solo mediante las funciones de abajo.
alter table public.torneo_clientes enable row level security;
alter table public.torneo_acceso   enable row level security;
revoke all on public.torneo_clientes, public.torneo_acceso from public, anon, authenticated;

do $$
declare
    v_clave text := 'CAMBIAR_ESTA_CLAVE';
begin
    if v_clave = 'CAMBIAR_' || 'ESTA_CLAVE' then
        if exists (select 1 from public.torneo_acceso) then return; end if;
        raise exception 'Antes de ejecutar por primera vez, escribe tu propia clave.';
    end if;
    if length(v_clave) < 8 then
        raise exception 'La clave debe tener 8 o más caracteres.';
    end if;
    insert into public.torneo_acceso (id, clave_hash)
    values (true, sha256(convert_to(v_clave, 'UTF8')))
    on conflict (id) do update set clave_hash = excluded.clave_hash;
end $$;

drop function if exists public.torneo_clientes_listar(text);
drop function if exists public.torneo_clientes_guardar(text, text, text, text, uuid);

create or replace function public.torneo_validar_clave(p_clave text)
returns void language plpgsql security definer set search_path = '' as $$
begin
    if not exists (
        select 1 from public.torneo_acceso
        where clave_hash = sha256(convert_to(coalesce(p_clave, ''), 'UTF8'))
    ) then
        perform pg_sleep(1);  -- frena a quien intente adivinar la clave
        raise exception 'CLAVE_INCORRECTA';
    end if;
end $$;

-- El RUT se guarda sin puntos y con guion: 12345678-5
create or replace function public.torneo_documento_ok(p_tipo text, p_documento text)
returns boolean language sql immutable set search_path = '' as $$
    select coalesce(case
        when p_tipo = 'rut' then p_documento ~ '^[1-9][0-9]{5,7}-[0-9K]$'
        when p_tipo in ('pasaporte', 'extranjero') then p_documento ~ '^[A-Z0-9-]{3,30}$'
    end, false)
$$;

-- Devuelve todo en un solo JSON para no toparse con el límite de 1.000 filas
create function public.torneo_clientes_listar(p_clave text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
    perform public.torneo_validar_clave(p_clave);
    return (select coalesce(jsonb_agg(to_jsonb(c) order by lower(c.apellidos), lower(c.nombres)), '[]'::jsonb)
            from public.torneo_clientes c);
end $$;

-- Sin p_id agrega un cliente; con p_id lo edita
create or replace function public.torneo_clientes_guardar(
    p_clave text, p_nombres text, p_apellidos text, p_tipo_documento text, p_documento text,
    p_telefono text default '', p_nota text default '', p_id uuid default null
)
returns public.torneo_clientes language plpgsql security definer set search_path = '' as $$
declare
    v_fila public.torneo_clientes;
begin
    perform public.torneo_validar_clave(p_clave);
    if btrim(coalesce(p_nombres, '')) = '' or btrim(coalesce(p_apellidos, '')) = '' then
        raise exception 'DATOS_INCOMPLETOS';
    end if;
    if not public.torneo_documento_ok(p_tipo_documento, p_documento) then
        raise exception 'DOCUMENTO_INVALIDO';
    end if;
    if p_id is null then
        insert into public.torneo_clientes (nombres, apellidos, tipo_documento, documento, telefono, nota)
        values (btrim(p_nombres), btrim(p_apellidos), p_tipo_documento, p_documento,
                btrim(coalesce(p_telefono, '')), btrim(coalesce(p_nota, '')))
        returning * into v_fila;
    else
        update public.torneo_clientes set
            nombres = btrim(p_nombres),
            apellidos = btrim(p_apellidos),
            tipo_documento = p_tipo_documento,
            documento = p_documento,
            telefono = btrim(coalesce(p_telefono, '')),
            nota = btrim(coalesce(p_nota, '')),
            actualizado_en = now()
        where id = p_id
        returning * into v_fila;
        if not found then raise exception 'CLIENTE_NO_EXISTE'; end if;
    end if;
    return v_fila;
end $$;

-- Agrega muchos de una vez. A quien ya está (mismo documento) no lo modifica.
-- Devuelve cuántos clientes nuevos quedaron.
create or replace function public.torneo_clientes_importar(p_clave text, p_clientes jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
    v_nuevos integer;
begin
    perform public.torneo_validar_clave(p_clave);
    insert into public.torneo_clientes (nombres, apellidos, tipo_documento, documento)
    select btrim(x.nombres), btrim(x.apellidos), x.tipo_documento, x.documento
    from jsonb_to_recordset(p_clientes) as x(nombres text, apellidos text, tipo_documento text, documento text)
    where btrim(coalesce(x.nombres, '')) <> '' and btrim(coalesce(x.apellidos, '')) <> ''
      and public.torneo_documento_ok(x.tipo_documento, x.documento)
    on conflict (tipo_documento, documento) where documento <> '' do nothing;
    get diagnostics v_nuevos = row_count;
    return v_nuevos;
end $$;

create or replace function public.torneo_clientes_borrar(p_clave text, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
    perform public.torneo_validar_clave(p_clave);
    delete from public.torneo_clientes where id = p_id;
end $$;

revoke all on function
    public.torneo_validar_clave(text),
    public.torneo_documento_ok(text, text),
    public.torneo_clientes_listar(text),
    public.torneo_clientes_guardar(text, text, text, text, text, text, text, uuid),
    public.torneo_clientes_importar(text, jsonb),
    public.torneo_clientes_borrar(text, uuid)
from public, anon, authenticated;

grant execute on function
    public.torneo_clientes_listar(text),
    public.torneo_clientes_guardar(text, text, text, text, text, text, text, uuid),
    public.torneo_clientes_importar(text, jsonb),
    public.torneo_clientes_borrar(text, uuid)
to anon, authenticated;

commit;

notify pgrst, 'reload schema';
