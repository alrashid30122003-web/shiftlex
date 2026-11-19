-- The managers of branches B and C are shown as Roberta and Povilas (asked for by the student on 19 Nov 2026;
-- invented names, like all names in branches B and C).
-- The demo logins change with the names: asta@ becomes roberta@, tomas@ becomes povilas@ (same password).
-- A migration: NEVER edit after it has been deployed — add a new migration instead.
update users set email = 'roberta@demo.shiftlex.lt' where email = 'asta@demo.shiftlex.lt';
update profiles set full_name = 'Roberta'
where user_id = (select id from users where email = 'roberta@demo.shiftlex.lt');

update users set email = 'povilas@demo.shiftlex.lt' where email = 'tomas@demo.shiftlex.lt';
update profiles set full_name = 'Povilas'
where user_id = (select id from users where email = 'povilas@demo.shiftlex.lt');

-- The name of the person who acted is kept as text in the history of a replacement and in the corrections after a
-- closed month. So that the demonstration shows one name for one person, the old names are replaced there too.
update cover_events set actor = 'Roberta' where actor = 'Asta R.';
update cover_events set actor = 'Povilas' where actor = 'Tomas G.';
update corrections  set actor = 'Roberta' where actor = 'Asta R.';
update corrections  set actor = 'Povilas' where actor = 'Tomas G.';
