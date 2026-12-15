-- T30: the setup page closes once setup has been done, no longer when the
-- first staff account exists (the site's creator makes the owner account).
-- A site that already has an account has been set up.
insert into settings (key, value)
select 'setup.done', 'true'::jsonb
where exists (select 1 from staff)
on conflict (key) do nothing;
