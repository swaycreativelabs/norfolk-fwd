-- Daily schedule for the 5-day knock nudge. Run once in the Supabase SQL editor after schema.sql.
-- Runs at 14:00 UTC (9 a.m. Eastern in winter, 10 a.m. in summer). Re-running just updates the schedule.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule(
  'knock-nudge-daily',
  '0 14 * * *',
  $$ select net.http_post(
       url     := 'https://gbvlapzrxahvlycqtdlz.supabase.co/functions/v1/knock-nudge',
       headers := '{"Content-Type":"application/json"}'::jsonb,
       body    := '{}'::jsonb) $$
);
-- To stop it:  select cron.unschedule('knock-nudge-daily');
