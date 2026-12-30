-- Solo local: se ejecuta antes de las migraciones (`supabase start` / `db reset`).
-- En el proyecto hospedado, esta función la crea el asesor de Supabase al tildar
-- "RLS automático"; la migración inicial la da por existente. Acá queda un stub vacío
-- (no activa nada: cada migración activa RLS explícitamente).
create or replace function public.rls_auto_enable() returns void
language sql as $$ select 1 $$;
