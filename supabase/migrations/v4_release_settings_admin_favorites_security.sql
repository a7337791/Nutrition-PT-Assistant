-- =========================================================
-- Nutrition PT Assistant v4 — release migration (idempotent, additive; nothing is dropped or deleted)
--  1. clients.start_month  (Month 1 of each client) + clients.social
--  2. profiles.phone + profiles.social (+ validation)
--  3. favorite_meals (per-coach "أكلاتي المفضلة")
--  4. update_my_profile()  (the only way a user edits his own profile: role / active can never be touched)
--  5. security hardening: self-sign-up can no longer create an ACTIVE trainer, table / function grants tightened,
--     RLS policies evaluated once per query, missing foreign-key indexes
-- =========================================================

-- ---------- validation of social links: only https URLs, only known keys ----------
create or replace function public.valid_social(j jsonb)
returns boolean
language sql immutable
as $$
    select j is null or (
        jsonb_typeof(j) = 'object'
        and not exists (
            select 1 from jsonb_each(j) e
            where e.key not in ('instagram', 'facebook', 'tiktok', 'youtube', 'x')
               or jsonb_typeof(e.value) <> 'string'
               or (e.value #>> '{}') !~ '^https?://[^[:space:]<>"'']{1,190}$'
        )
    );
$$;

-- ---------- 1) clients ----------
alter table public.clients add column if not exists start_month date;
alter table public.clients add column if not exists social jsonb;

update public.clients c
set start_month = x.m
from (
    select c2.id,
           min(q.m) as m
    from public.clients c2
    cross join lateral (
        select date_trunc('month', c2.created_at at time zone 'Africa/Cairo')::date as m
        union all select date_trunc('month', i.measured_at)::date from public.inbody_records i where i.client_id = c2.id
        union all select cm.month_start from public.client_months cm where cm.client_id = c2.id
        union all select fp.month_start from public.food_plans fp where fp.client_id = c2.id
        union all select tp.month_start from public.training_plans tp where tp.client_id = c2.id
    ) q
    group by c2.id
) x
where c.id = x.id and c.start_month is null;

alter table public.clients
    alter column start_month set default (date_trunc('month', now() at time zone 'Africa/Cairo')::date);
alter table public.clients alter column start_month set not null;

alter table public.clients drop constraint if exists clients_start_month_check;
alter table public.clients add constraint clients_start_month_check check (extract(day from start_month) = 1);
alter table public.clients drop constraint if exists clients_social_check;
alter table public.clients add constraint clients_social_check check (public.valid_social(social));

-- every client has a row for his first month (Month 1)
insert into public.client_months (client_id, month_start)
select id, start_month from public.clients
on conflict (client_id, month_start) do nothing;

-- ---------- 2) profiles ----------
alter table public.profiles add column if not exists phone text;
alter table public.profiles add column if not exists social jsonb;
alter table public.profiles drop constraint if exists profiles_phone_check;
alter table public.profiles add constraint profiles_phone_check check (phone is null or length(phone) <= 30);
alter table public.profiles drop constraint if exists profiles_social_check;
alter table public.profiles add constraint profiles_social_check check (public.valid_social(social));
alter table public.profiles drop constraint if exists profiles_full_name_len;
alter table public.profiles add constraint profiles_full_name_len check (length(coalesce(full_name, '')) <= 80);

-- ---------- 3) favorite meals (private to the coach who saved them) ----------
create table if not exists public.favorite_meals (
    id uuid primary key default gen_random_uuid(),
    trainer_id uuid not null references public.profiles(id) on delete cascade,
    name text not null check (length(btrim(name)) > 0 and length(name) <= 80),
    -- [{food_id, custom_food_id, food_name, grams, calories, protein, carbs, fat, fiber}]
    items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 60),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
create unique index if not exists uq_favorite_meals_trainer_name on public.favorite_meals (trainer_id, lower(btrim(name)));
create index if not exists idx_favorite_meals_trainer on public.favorite_meals (trainer_id);

drop trigger if exists trg_favorite_meals_updated_at on public.favorite_meals;
create trigger trg_favorite_meals_updated_at before update on public.favorite_meals
for each row execute function public.set_updated_at();

alter table public.favorite_meals enable row level security;
drop policy if exists favorite_meals_select on public.favorite_meals;
drop policy if exists favorite_meals_insert on public.favorite_meals;
drop policy if exists favorite_meals_update on public.favorite_meals;
drop policy if exists favorite_meals_delete on public.favorite_meals;
create policy favorite_meals_select on public.favorite_meals for select to authenticated
    using (trainer_id = (select auth.uid()) and public.is_active_user());
create policy favorite_meals_insert on public.favorite_meals for insert to authenticated
    with check (trainer_id = (select auth.uid()) and public.is_active_user());
create policy favorite_meals_update on public.favorite_meals for update to authenticated
    using (trainer_id = (select auth.uid()) and public.is_active_user())
    with check (trainer_id = (select auth.uid()) and public.is_active_user());
create policy favorite_meals_delete on public.favorite_meals for delete to authenticated
    using (trainer_id = (select auth.uid()) and public.is_active_user());

-- ---------- 4) a user edits ONLY his own name / phone / social links ----------
create or replace function public.update_my_profile(p_full_name text, p_phone text, p_social jsonb)
returns public.profiles
language plpgsql security definer set search_path = public, pg_temp
as $$
declare r public.profiles;
begin
    if auth.uid() is null then
        raise exception 'not authenticated';
    end if;

    update public.profiles
    set full_name = coalesce(nullif(btrim(coalesce(p_full_name, '')), ''), full_name),
        phone = nullif(btrim(coalesce(p_phone, '')), ''),
        social = case when p_social is null or p_social = '{}'::jsonb then null else p_social end
    where id = auth.uid() and active = true
    returning * into r;

    if not found then
        raise exception 'profile not found or inactive';
    end if;
    return r;
end;
$$;

-- ---------- 5) hardening ----------
-- Self sign-up through the public Supabase Auth API must never create a working account:
-- profiles created by the trigger start INACTIVE. The admin-users Edge Function activates the trainers it creates.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
    insert into public.profiles (id, full_name, role, active)
    values (new.id, left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 80), 'trainer', false)
    on conflict (id) do nothing;
    return new;
end;
$$;

-- tables: the anonymous role has no business touching app tables; nobody needs TRUNCATE / REFERENCES / TRIGGER via the API
revoke all on all tables in schema public from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke truncate, references, trigger on tables from authenticated;

-- functions: not callable by anon / public; trigger functions are not callable through the API at all
do $$
declare f record;
begin
    for f in
        select p.oid::regprocedure as sig, (p.prorettype = 'trigger'::regtype) as is_trigger
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname <> 'valid_social'
    loop
        execute format('revoke execute on function %s from public, anon', f.sig);
        if f.is_trigger then
            execute format('revoke execute on function %s from authenticated', f.sig);
        else
            execute format('grant execute on function %s to authenticated, service_role', f.sig);
        end if;
    end loop;
end $$;

-- RLS: evaluate auth.uid() once per query instead of once per row
drop policy if exists clients_select on public.clients;
drop policy if exists clients_insert on public.clients;
drop policy if exists clients_update on public.clients;
drop policy if exists clients_delete on public.clients;
create policy clients_select on public.clients for select to authenticated
    using (public.is_admin() or (trainer_id = (select auth.uid()) and public.is_active_trainer()));
create policy clients_insert on public.clients for insert to authenticated
    with check (public.is_admin() or (trainer_id = (select auth.uid()) and public.is_active_trainer()));
create policy clients_update on public.clients for update to authenticated
    using (public.is_admin() or (trainer_id = (select auth.uid()) and public.is_active_trainer()))
    with check (public.is_admin() or (trainer_id = (select auth.uid()) and public.is_active_trainer()));
create policy clients_delete on public.clients for delete to authenticated
    using (public.is_admin() or (trainer_id = (select auth.uid()) and public.is_active_trainer()));

drop policy if exists custom_foods_select on public.custom_foods;
drop policy if exists custom_foods_insert on public.custom_foods;
drop policy if exists custom_foods_update on public.custom_foods;
drop policy if exists custom_foods_delete on public.custom_foods;
create policy custom_foods_select on public.custom_foods for select to authenticated
    using (trainer_id = (select auth.uid()) and public.is_active_user());
create policy custom_foods_insert on public.custom_foods for insert to authenticated
    with check (trainer_id = (select auth.uid()) and public.is_active_user());
create policy custom_foods_update on public.custom_foods for update to authenticated
    using (trainer_id = (select auth.uid()) and public.is_active_user())
    with check (trainer_id = (select auth.uid()) and public.is_active_user());
create policy custom_foods_delete on public.custom_foods for delete to authenticated
    using (trainer_id = (select auth.uid()) and public.is_active_user());

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles for select to authenticated
    using (id = (select auth.uid()) or public.is_admin());

-- missing foreign-key indexes
create index if not exists idx_clients_trainer on public.clients (trainer_id);
create index if not exists idx_food_plan_items_food on public.food_plan_items (food_id);
create index if not exists idx_food_plan_items_custom_food on public.food_plan_items (custom_food_id);
