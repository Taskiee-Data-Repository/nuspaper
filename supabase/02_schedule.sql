-- Newsly: step 2 of 2. Run this AFTER the app is live on Vercel.
-- It collects news every 30 minutes and clears old, unsaved news once a day.
-- Replace the two values below. CRON_SECRET must match the one in Vercel.
-- Do not save your real values into the GitHub copy of this file.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

do $$
declare
  app_url     text := 'https://YOUR-APP.vercel.app';
  cron_secret text := 'YOUR_CRON_SECRET';
begin
  if app_url like '%YOUR-APP%' or cron_secret = 'YOUR_CRON_SECRET' then
    raise exception 'Replace YOUR-APP and YOUR_CRON_SECRET with your own values, then run this again.';
  end if;
  perform vault.update_secret(id, rtrim(app_url, '/')) from vault.secrets where name = 'newsly_app_url';
  if not found then perform vault.create_secret(rtrim(app_url, '/'), 'newsly_app_url'); end if;
  perform vault.update_secret(id, cron_secret) from vault.secrets where name = 'newsly_cron_secret';
  if not found then perform vault.create_secret(cron_secret, 'newsly_cron_secret'); end if;
end $$;

select cron.schedule('newsly-collect', '*/30 * * * *', $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'newsly_app_url') || '/api/cron/collect',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'newsly_cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
$job$);

select cron.schedule('newsly-clean-up', '15 21 * * *', $job$ select public.clean_up_old_news(90); $job$);

select jobname, schedule, active from cron.job where jobname like 'newsly-%';
