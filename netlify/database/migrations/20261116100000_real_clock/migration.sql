-- Real date or demo mode.
-- settings.demo_now is the demo clock; when it is empty the whole system follows the real time (app_now(), app_today()).
-- demo_saved remembers where the demo clock stood while the real date is used, so demo mode can be switched on again.
alter table settings add column demo_saved timestamptz;
