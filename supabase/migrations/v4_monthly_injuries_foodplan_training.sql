-- =========================================================
-- V4: MONTHLY CLIENT PAGES + INJURIES + FOOD PLAN + TRAINING PLANS
-- Client -> Month -> data. A "month" is identified by (client_id, month_start),
-- where month_start is always the 1st day of a calendar month.
--   * InBody records belong to the month of their measured_at date (no new column needed).
--   * client_months holds the month's own data (notes); food_plans / training_plans are one per client+month.
--   * injuries belong to the client and are shown in every month they overlap (injury_date .. healed_date).
-- Everything is idempotent (safe to re-run) and only ADDS: no existing table, id or row is changed,
-- except clients.notes which becomes optional (the app already treated it as optional).
-- =========================================================

-- Optional client fields must never block saving.
alter table public.clients alter column notes drop not null;

-- "Does the client have an injury?"  yes / no / NULL (= not specified)
alter table public.clients add column if not exists injury_status text;
alter table public.clients drop constraint if exists clients_injury_status_check;
alter table public.clients add constraint clients_injury_status_check
    check (injury_status is null or injury_status in ('yes', 'no'));

-- ---------- one row per client + month (monthly notes; also marks the month as existing) ----------
create table if not exists public.client_months (
    id uuid primary key default gen_random_uuid(),
    client_id uuid not null references public.clients(id) on delete cascade,
    month_start date not null check (extract(day from month_start) = 1),
    notes text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (client_id, month_start)
);

-- ---------- injuries (all optional except the injury itself) ----------
create table if not exists public.client_injuries (
    id uuid primary key default gen_random_uuid(),
    client_id uuid not null references public.clients(id) on delete cascade,
    category text,                       -- body region key from the app catalog (knee, shoulder, ...)
    injury_key text,                     -- catalog key (acl_tear, ...) or NULL for a free-text injury
    custom_name text,                    -- free text when the injury is not in the catalog
    side text check (side is null or side in ('right', 'left', 'both')),
    injury_date date,
    healed_date date,                    -- NULL = still active
    notes text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint client_injuries_has_name check (
        injury_key is not null or length(btrim(coalesce(custom_name, ''))) > 0
    ),
    constraint client_injuries_dates check (
        injury_date is null or healed_date is null or healed_date >= injury_date
    )
);

-- ---------- food plan: what the client has at home + how much of it to eat ----------
create table if not exists public.food_plans (
    id uuid primary key default gen_random_uuid(),
    client_id uuid not null references public.clients(id) on delete cascade,
    month_start date not null check (extract(day from month_start) = 1),
    title text,
    notes text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (client_id, month_start)
);

create table if not exists public.food_plan_items (
    id uuid primary key default gen_random_uuid(),
    plan_id uuid not null references public.food_plans(id) on delete cascade,
    food_id uuid references public.foods(id) on delete set null,
    custom_food_id uuid references public.custom_foods(id) on delete set null,
    food_name text not null check (length(btrim(food_name)) > 0),
    amount numeric not null check (amount > 0),          -- quantity as entered (150 g, or 3 eggs)
    unit text not null default 'g',                      -- 'g' or the food's serving unit
    grams numeric check (grams is null or grams > 0),    -- effective grams (NULL for free-entry items)
    calories numeric not null default 0 check (calories >= 0),
    protein numeric not null default 0 check (protein >= 0),
    carbs numeric not null default 0 check (carbs >= 0),
    fat numeric not null default 0 check (fat >= 0),
    fiber numeric not null default 0 check (fiber >= 0),
    notes text,
    item_order integer not null default 0,
    created_at timestamptz not null default now()
);

-- ---------- training plans ----------
create table if not exists public.training_plans (
    id uuid primary key default gen_random_uuid(),
    client_id uuid not null references public.clients(id) on delete cascade,
    month_start date not null check (extract(day from month_start) = 1),
    template text not null default 'custom' check (length(template) <= 40),
    title text,
    notes text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (client_id, month_start)
);

create table if not exists public.training_plan_days (
    id uuid primary key default gen_random_uuid(),
    plan_id uuid not null references public.training_plans(id) on delete cascade,
    day_order integer not null default 0,
    name text not null default '',
    muscles text[] not null default '{}',
    exercises jsonb not null default '[]'::jsonb,        -- [{name, sets, reps, notes}]
    notes text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists idx_client_months_client on public.client_months(client_id);
create index if not exists idx_client_injuries_client on public.client_injuries(client_id);
create index if not exists idx_food_plans_client on public.food_plans(client_id);
create index if not exists idx_food_plan_items_plan on public.food_plan_items(plan_id);
create index if not exists idx_training_plans_client on public.training_plans(client_id);
create index if not exists idx_training_days_plan on public.training_plan_days(plan_id);

drop trigger if exists trg_client_months_updated_at on public.client_months;
create trigger trg_client_months_updated_at before update on public.client_months for each row execute function public.set_updated_at();
drop trigger if exists trg_client_injuries_updated_at on public.client_injuries;
create trigger trg_client_injuries_updated_at before update on public.client_injuries for each row execute function public.set_updated_at();
drop trigger if exists trg_food_plans_updated_at on public.food_plans;
create trigger trg_food_plans_updated_at before update on public.food_plans for each row execute function public.set_updated_at();
drop trigger if exists trg_training_plans_updated_at on public.training_plans;
create trigger trg_training_plans_updated_at before update on public.training_plans for each row execute function public.set_updated_at();
drop trigger if exists trg_training_days_updated_at on public.training_plan_days;
create trigger trg_training_days_updated_at before update on public.training_plan_days for each row execute function public.set_updated_at();

-- A custom food can only be used in the plans of clients that belong to the coach who owns that food.
create or replace function public.validate_food_plan_item()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
    if new.custom_food_id is not null and not exists (
        select 1
        from public.custom_foods cf
        join public.food_plans p on p.id = new.plan_id
        join public.clients c on c.id = p.client_id
        where cf.id = new.custom_food_id and cf.trainer_id = c.trainer_id
    ) then
        raise exception 'custom food does not belong to the trainer of this client';
    end if;
    return new;
end;
$$;

drop trigger if exists trg_validate_food_plan_item on public.food_plan_items;
create trigger trg_validate_food_plan_item before insert or update on public.food_plan_items
for each row execute function public.validate_food_plan_item();

-- ---------- RLS: same rule as the rest of the app (can_access_client) ----------
alter table public.client_months enable row level security;
alter table public.client_injuries enable row level security;
alter table public.food_plans enable row level security;
alter table public.food_plan_items enable row level security;
alter table public.training_plans enable row level security;
alter table public.training_plan_days enable row level security;

do $$
declare t text;
begin
    foreach t in array array['client_months', 'client_injuries', 'food_plans', 'training_plans'] loop
        execute format('drop policy if exists %I on public.%I', t || '_select', t);
        execute format('drop policy if exists %I on public.%I', t || '_insert', t);
        execute format('drop policy if exists %I on public.%I', t || '_update', t);
        execute format('drop policy if exists %I on public.%I', t || '_delete', t);
        execute format('create policy %I on public.%I for select to authenticated using (public.can_access_client(client_id))', t || '_select', t);
        execute format('create policy %I on public.%I for insert to authenticated with check (public.can_access_client(client_id))', t || '_insert', t);
        execute format('create policy %I on public.%I for update to authenticated using (public.can_access_client(client_id)) with check (public.can_access_client(client_id))', t || '_update', t);
        execute format('create policy %I on public.%I for delete to authenticated using (public.can_access_client(client_id))', t || '_delete', t);
    end loop;

    -- child tables: access through the parent plan
    foreach t in array array['food_plan_items:food_plans', 'training_plan_days:training_plans'] loop
        declare child text := split_part(t, ':', 1); parent text := split_part(t, ':', 2);
        begin
            execute format('drop policy if exists %I on public.%I', child || '_select', child);
            execute format('drop policy if exists %I on public.%I', child || '_insert', child);
            execute format('drop policy if exists %I on public.%I', child || '_update', child);
            execute format('drop policy if exists %I on public.%I', child || '_delete', child);
            execute format('create policy %I on public.%I for select to authenticated using (exists (select 1 from public.%I p where p.id = plan_id and public.can_access_client(p.client_id)))', child || '_select', child, parent);
            execute format('create policy %I on public.%I for insert to authenticated with check (exists (select 1 from public.%I p where p.id = plan_id and public.can_access_client(p.client_id)))', child || '_insert', child, parent);
            execute format('create policy %I on public.%I for update to authenticated using (exists (select 1 from public.%I p where p.id = plan_id and public.can_access_client(p.client_id))) with check (exists (select 1 from public.%I p where p.id = plan_id and public.can_access_client(p.client_id)))', child || '_update', child, parent, parent);
            execute format('create policy %I on public.%I for delete to authenticated using (exists (select 1 from public.%I p where p.id = plan_id and public.can_access_client(p.client_id)))', child || '_delete', child, parent);
        end;
    end loop;
end $$;

