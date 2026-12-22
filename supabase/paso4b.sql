-- =====================================================================
-- DnD-Web · Paso 4 (parte 2) · Estado de combate en Supabase
-- (vida actual, ranuras y usos gastados, Hit Dice, turno, equipado, descansos pendientes, etc.)
-- Pegar TODO en Supabase → SQL Editor → New query → Run. Se corre una sola vez,
-- DESPUÉS de paso4.sql.
-- =====================================================================

-- Un registro por personaje y por modo. "datos" guarda cada dato con el mismo nombre que usa la
-- hoja (ej. "vidaActual": "54", "ranurasHechizos": "{...}").
create table public.estados (
    personaje_id text not null references public.personajes (id) on delete cascade,
    modo         text not null check (modo in ('offline', 'online')),
    datos        jsonb not null default '{}'::jsonb,
    actualizado  timestamptz not null default now(),
    primary key (personaje_id, modo)
);

alter table public.estados enable row level security;

-- Leer: cualquiera (las hojas se abren sin usuario).
create policy "leer estados" on public.estados
    for select to anon, authenticated using (true);
grant select on public.estados to anon, authenticated;

-- Guardar: se mezclan los cambios con lo que ya había. Un dato en null se borra.
create function public.guardar_estado(p_id text, p_modo text, p_cambios jsonb)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_fecha timestamptz;
begin
    insert into public.estados (personaje_id, modo, datos)
    values (p_id, p_modo, jsonb_strip_nulls(p_cambios))
    on conflict (personaje_id, modo) do update
        set datos = jsonb_strip_nulls(public.estados.datos || excluded.datos || p_cambios),
            actualizado = now()
    returning actualizado into v_fecha;
    return v_fecha;
end;
$$;

revoke all on function public.guardar_estado(text, text, jsonb) from public;
grant execute on function public.guardar_estado(text, text, jsonb) to anon, authenticated;
