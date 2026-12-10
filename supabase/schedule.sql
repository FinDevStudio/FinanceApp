-- Run once in the Supabase SQL editor, AFTER the app is deployed.
-- Replace https://YOUR-APP and YOUR-CRON-SECRET (the same value as CRON_SECRET) before running.
-- Supabase cron uses UTC; the Indian time is written beside each line.

create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public.run_app_job(job text) returns bigint language sql security definer set search_path = '' as $$
  select net.http_post(
    url := 'https://YOUR-APP/api/cron/' || job,
    headers := jsonb_build_object('Authorization', 'Bearer YOUR-CRON-SECRET', 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000
  );
$$;
revoke all on function public.run_app_job(text) from public, anon, authenticated;

select cron.schedule('nav-night',   '0 18 * * *',          $$ select public.run_app_job('nav') $$);      -- 11:30 pm
select cron.schedule('nav-morning', '0 5 * * *',           $$ select public.run_app_job('nav') $$);      -- 10:30 am
select cron.schedule('gold-a',      '30 3,8,11,14 * * *',  $$ select public.run_app_job('gold') $$);     -- 9 am, 2 pm, 5 pm, 8 pm
select cron.schedule('gold-b',      '0 6 * * *',           $$ select public.run_app_job('gold') $$);     -- 11:30 am
select cron.schedule('ipo-a',       '30 4,12 * * *',       $$ select public.run_app_job('ipo') $$);      -- 10 am, 6 pm
select cron.schedule('ipo-b',       '0 7 * * *',           $$ select public.run_app_job('ipo') $$);      -- 12:30 pm
select cron.schedule('ipo-c',       '30 9 * * *',          $$ select public.run_app_job('ipo') $$);      -- 3 pm
select cron.schedule('ipo-gmp-a',   '30 3,6,9,12 * * *',   $$ select public.run_app_job('ipo_gmp') $$); -- 9 am, 12 pm, 3 pm, 6 pm
select cron.schedule('ipo-gmp-b',   '0 5,8,11,14 * * *',   $$ select public.run_app_job('ipo_gmp') $$); -- 10:30 am, 1:30 pm, 4:30 pm, 7:30 pm
select cron.schedule('ipo-gmp-c',   '30 15 * * *',         $$ select public.run_app_job('ipo_gmp') $$); -- 9 pm
select cron.schedule('backfill',    '15,45 * * * *',       $$ select public.run_app_job('backfill') $$); -- every half hour
select cron.schedule('gold-history', '30 19 * * *',        $$ select public.run_app_job('gold_history') $$); -- 1 am
select cron.schedule('news',         '35 * * * *',         $$ select public.run_app_job('news') $$);         -- every hour
select cron.schedule('credit-cards', '30 20 * * *',       $$ select public.run_app_job('credit_cards') $$); -- daily at 2 am IST
select cron.schedule('reminders',    '*/5 * * * *',        $$ select public.run_app_job('reminders') $$);    -- every 5 minutes
