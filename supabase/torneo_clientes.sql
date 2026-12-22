-- ══════════════════════════════════════════════════════════════════════
-- CLIENTES DEL TORNEO TEXAS HOLD'EM
--
-- Solo CREA cosas nuevas, todas con el nombre "torneo_...". No modifica,
-- lee ni borra ninguna tabla que ya exista en el proyecto.
--
-- Cómo aplicarlo:
--   1. Cambia CAMBIAR_ESTA_CLAVE (más abajo) por una clave tuya de 8 o más
--      caracteres. Es la que pedirá el director para ver los clientes.
--   2. Supabase → SQL Editor → pega todo → Run.
--
-- Se puede ejecutar de nuevo sin perder clientes; sirve para cambiar la clave.
-- No guardes en GitHub una copia de este archivo con tu clave escrita.
-- ══════════════════════════════════════════════════════════════════════

begin;

create table if not exists public.torneo_clientes (
    id             uuid primary key default gen_random_uuid(),
    nombre         text not null check (nombre = btrim(nombre) and nombre <> ''),
    telefono       text not null default '',
    nota           text not null default '',
    creado_en      timestamptz not null default now(),
    actualizado_en timestamptz not null default now()
);

-- Un mismo nombre no se repite, aunque cambien las mayúsculas
create unique index if not exists torneo_clientes_nombre on public.torneo_clientes (lower(nombre));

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
    if v_clave = 'CAMBIAR_' || 'ESTA_CLAVE' or length(v_clave) < 8 then
        raise exception 'Antes de ejecutar, escribe tu propia clave de 8 o más caracteres.';
    end if;
    insert into public.torneo_acceso (id, clave_hash)
    values (true, sha256(convert_to(v_clave, 'UTF8')))
    on conflict (id) do update set clave_hash = excluded.clave_hash;
end $$;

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

create or replace function public.torneo_clientes_listar(p_clave text)
returns setof public.torneo_clientes language plpgsql security definer set search_path = '' as $$
begin
    perform public.torneo_validar_clave(p_clave);
    return query select * from public.torneo_clientes order by lower(nombre);
end $$;

-- Sin p_id agrega; si el nombre ya existe, devuelve ese cliente y solo
-- completa el teléfono o la nota cuando vienen escritos. Con p_id, edita.
create or replace function public.torneo_clientes_guardar(
    p_clave text, p_nombre text, p_telefono text default '', p_nota text default '', p_id uuid default null
)
returns public.torneo_clientes language plpgsql security definer set search_path = '' as $$
declare
    v_fila public.torneo_clientes;
begin
    perform public.torneo_validar_clave(p_clave);
    if p_id is null then
        insert into public.torneo_clientes as c (nombre, telefono, nota)
        values (btrim(p_nombre), btrim(coalesce(p_telefono, '')), btrim(coalesce(p_nota, '')))
        on conflict (lower(nombre)) do update set
            telefono = coalesce(nullif(excluded.telefono, ''), c.telefono),
            nota = coalesce(nullif(excluded.nota, ''), c.nota),
            actualizado_en = now()
        returning * into v_fila;
    else
        update public.torneo_clientes set
            nombre = btrim(p_nombre),
            telefono = btrim(coalesce(p_telefono, '')),
            nota = btrim(coalesce(p_nota, '')),
            actualizado_en = now()
        where id = p_id
        returning * into v_fila;
        if not found then raise exception 'CLIENTE_NO_EXISTE'; end if;
    end if;
    return v_fila;
end $$;

create or replace function public.torneo_clientes_borrar(p_clave text, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
    perform public.torneo_validar_clave(p_clave);
    delete from public.torneo_clientes where id = p_id;
end $$;

revoke all on function
    public.torneo_validar_clave(text),
    public.torneo_clientes_listar(text),
    public.torneo_clientes_guardar(text, text, text, text, uuid),
    public.torneo_clientes_borrar(text, uuid)
from public, anon, authenticated;

grant execute on function
    public.torneo_clientes_listar(text),
    public.torneo_clientes_guardar(text, text, text, text, uuid),
    public.torneo_clientes_borrar(text, uuid)
to anon, authenticated;

commit;

notify pgrst, 'reload schema';
