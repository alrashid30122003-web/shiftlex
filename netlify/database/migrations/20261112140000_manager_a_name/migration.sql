-- Branch A's manager is shown as Jovita (asked for by the student on 12 Nov 2026).
-- The demo login changes with the name: rasa@demo.shiftlex.lt becomes jovita@demo.shiftlex.lt (same password).
-- A migration: NEVER edit after it has been deployed — add a new migration instead.
update users set email = 'jovita@demo.shiftlex.lt' where email = 'rasa@demo.shiftlex.lt';
update profiles set full_name = 'Jovita'
where user_id = (select id from users where email = 'jovita@demo.shiftlex.lt');
