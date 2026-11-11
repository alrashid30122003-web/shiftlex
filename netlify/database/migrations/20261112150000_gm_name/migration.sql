-- The general manager is shown as Lina (asked for by the student on 12 Nov 2026).
-- The demo login changes with the name: andrius@demo.shiftlex.lt becomes lina@demo.shiftlex.lt (same password).
-- A migration: NEVER edit after it has been deployed — add a new migration instead.
update users set email = 'lina@demo.shiftlex.lt' where email = 'andrius@demo.shiftlex.lt';
update profiles set full_name = 'Lina'
where user_id = (select id from users where email = 'lina@demo.shiftlex.lt');
