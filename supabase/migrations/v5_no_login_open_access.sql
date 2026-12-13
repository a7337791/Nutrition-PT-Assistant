-- v5: NO LOGIN MODE. Adds anon policies so the app works without sign-in.
-- WARNING: anyone who has the site URL + public key can read and change ALL client data.
-- Additive only: no table/data is dropped; existing authenticated policies stay.
-- Rollback: drop the *_anon_all / foods_anon_select policies listed below.

drop policy if exists client_injuries_anon_all on public.client_injuries;
create policy client_injuries_anon_all on public.client_injuries for all to anon using (true) with check (true);
drop policy if exists client_months_anon_all on public.client_months;
create policy client_months_anon_all on public.client_months for all to anon using (true) with check (true);
drop policy if exists clients_anon_all on public.clients;
create policy clients_anon_all on public.clients for all to anon using (true) with check (true);
drop policy if exists custom_foods_anon_all on public.custom_foods;
create policy custom_foods_anon_all on public.custom_foods for all to anon using (true) with check (true);
drop policy if exists favorite_meals_anon_all on public.favorite_meals;
create policy favorite_meals_anon_all on public.favorite_meals for all to anon using (true) with check (true);
drop policy if exists food_plan_items_anon_all on public.food_plan_items;
create policy food_plan_items_anon_all on public.food_plan_items for all to anon using (true) with check (true);
drop policy if exists food_plans_anon_all on public.food_plans;
create policy food_plans_anon_all on public.food_plans for all to anon using (true) with check (true);
drop policy if exists inbody_records_anon_all on public.inbody_records;
create policy inbody_records_anon_all on public.inbody_records for all to anon using (true) with check (true);
drop policy if exists meal_schedules_anon_all on public.meal_schedules;
create policy meal_schedules_anon_all on public.meal_schedules for all to anon using (true) with check (true);
drop policy if exists nutrition_plans_anon_all on public.nutrition_plans;
create policy nutrition_plans_anon_all on public.nutrition_plans for all to anon using (true) with check (true);
drop policy if exists plan_items_anon_all on public.plan_items;
create policy plan_items_anon_all on public.plan_items for all to anon using (true) with check (true);
drop policy if exists plan_meals_anon_all on public.plan_meals;
create policy plan_meals_anon_all on public.plan_meals for all to anon using (true) with check (true);
drop policy if exists schedule_meal_items_anon_all on public.schedule_meal_items;
create policy schedule_meal_items_anon_all on public.schedule_meal_items for all to anon using (true) with check (true);
drop policy if exists schedule_meals_anon_all on public.schedule_meals;
create policy schedule_meals_anon_all on public.schedule_meals for all to anon using (true) with check (true);
drop policy if exists training_plan_days_anon_all on public.training_plan_days;
create policy training_plan_days_anon_all on public.training_plan_days for all to anon using (true) with check (true);
drop policy if exists training_plans_anon_all on public.training_plans;
create policy training_plans_anon_all on public.training_plans for all to anon using (true) with check (true);

drop policy if exists foods_anon_select on public.foods;
create policy foods_anon_select on public.foods for select to anon using (active = true);

grant usage on schema public to anon;
grant select, insert, update, delete on public.client_injuries, public.client_months, public.clients, public.custom_foods, public.favorite_meals, public.food_plan_items, public.food_plans, public.inbody_records, public.meal_schedules, public.nutrition_plans, public.plan_items, public.plan_meals, public.schedule_meal_items, public.schedule_meals, public.training_plan_days, public.training_plans to anon;
grant select on public.foods to anon;
