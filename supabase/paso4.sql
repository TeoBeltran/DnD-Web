-- =====================================================================
-- DnD-Web · Paso 4 · Personajes en Supabase
-- Pegar TODO en Supabase → SQL Editor → New query → Run. Se corre una sola vez.
-- =====================================================================

-- Personajes: un registro por personaje, con toda la ficha en "datos".
create table public.personajes (
    id          text primary key,
    datos       jsonb not null,
    actualizado timestamptz not null default now()
);

-- Quién es DM (los usuarios de Authentication que pueden editar).
create table public.dm (
    user_id uuid primary key references auth.users (id) on delete cascade
);

alter table public.personajes enable row level security;
alter table public.dm enable row level security;

-- ¿El usuario que hace el pedido es DM?
create function public.es_dm()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (select 1 from public.dm where user_id = (select auth.uid()));
$$;

-- Leer personajes: cualquiera (la hoja Offline la abren los jugadores sin usuario).
create policy "leer personajes" on public.personajes
    for select to anon, authenticated using (true);

-- Crear, cambiar y borrar personajes: solo el DM.
create policy "dm crea personajes" on public.personajes
    for insert to authenticated with check ((select public.es_dm()));
create policy "dm cambia personajes" on public.personajes
    for update to authenticated using ((select public.es_dm())) with check ((select public.es_dm()));
create policy "dm borra personajes" on public.personajes
    for delete to authenticated using ((select public.es_dm()));

-- Cada usuario solo puede ver si él mismo es DM.
create policy "ver si soy dm" on public.dm
    for select to authenticated using (user_id = (select auth.uid()));

grant select on public.personajes to anon, authenticated;
grant insert, update, delete on public.personajes to authenticated;
grant select on public.dm to authenticated;

-- Sumar o restar unidades de un objeto del inventario (ej. tomar una poción).
-- Es lo único que se puede cambiar sin ser DM: solo la cantidad de ese objeto, nunca menos de 0.
create function public.cambiar_cantidad(p_id text, p_nombre text, p_delta integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_inv    jsonb;
    v_indice integer;
    v_nueva  integer;
begin
    select datos -> 'inventario' into v_inv
    from public.personajes where id = p_id
    for update;

    if v_inv is null then
        raise exception 'El personaje % no existe o no tiene inventario', p_id;
    end if;

    select (t.orden - 1)::integer into v_indice
    from jsonb_array_elements(v_inv) with ordinality as t(objeto, orden)
    where t.objeto ->> 'nombre' = p_nombre
    limit 1;

    if v_indice is null then
        raise exception 'El objeto % no está en el inventario de %', p_nombre, p_id;
    end if;

    v_nueva := greatest(0, coalesce((v_inv -> v_indice ->> 'cantidad')::numeric, 0)::integer + p_delta);

    update public.personajes
    set datos = jsonb_set(datos, array['inventario', v_indice::text, 'cantidad'], to_jsonb(v_nueva)),
        actualizado = now()
    where id = p_id;

    return v_nueva;
end;
$$;

revoke all on function public.es_dm() from public;
revoke all on function public.cambiar_cantidad(text, text, integer) from public;
grant execute on function public.es_dm() to anon, authenticated;
grant execute on function public.cambiar_cantidad(text, text, integer) to anon, authenticated;

-- Hacer DM a los usuarios que ya existen en Authentication (hoy, solo vos).
insert into public.dm (user_id) select id from auth.users;
