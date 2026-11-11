-- Branch A gets its real name and the first names of its staff (12 Nov 2026).
-- The student confirmed that the restaurant and these people agreed to be shown in the public demo.
-- Branches B and C and all surnames, phones, companies and codes stay fictional.
-- A migration: NEVER edit after it has been deployed — add a new migration instead.
--
-- People are matched by station and shift (shift 1 = pair slot 1, shift 2 = pair slot 2), not by worker code,
-- so it is right whatever happened in the branch before (e.g. a worker archived and replaced).
-- A slot nobody holds gets a new worker with the next free code.
do $$
declare
  a uuid := (select id from branches where letter = 'A');
  p record; st uuid; w uuid;
begin
  update branches set name = 'Molas Grill LT' where id = a;
  for p in
    select * from (values
      ('GR', 1, 'Aurimas'),   ('GR', 2, 'Zukradeen'),   -- Grill
      ('FR', 1, 'Azeez'),     ('FR', 2, 'MDT'),         -- Potato fryer
      ('BU', 1, 'Kistina'),   ('BU', 2, 'Lila'),        -- Burger
      ('SA', 1, 'Justina'),   ('SA', 2, 'Genovita'),    -- Salad
      ('MP', 1, 'Raimondas'), ('MP', 2, 'Fakradeen'),   -- Meat preparation
      ('PR', 1, 'Jhangir'),   ('PR', 2, 'Baiknoz'),     -- Preparation
      ('DW', 1, 'Sweta'),     ('DW', 2, 'Farzana'),     -- Dishwashing
      ('BA', 1, 'Kamile'),    ('BA', 2, 'Khalil'),      -- Bar
      ('AD', 1, 'Gabiya'),    ('AD', 2, 'Daiva')        -- Administrator
    ) v(code, slot, full_name)
  loop
    select id into st from stations where branch_id = a and code = p.code;
    continue when st is null;
    select id into w from workers
    where branch_id = a and station_id = st and pair_slot = p.slot and status <> 'archived' order by seq limit 1;
    if w is null then
      insert into workers (branch_id, full_name, station_id, pair_slot) values (a, p.full_name, st, p.slot);
    else
      -- citizenship and permit dates were not given for these people: the invented values are cleared
      update workers set full_name = p.full_name, citizenship = 'EU', permit_expires = null where id = w;
      update profiles set full_name = p.full_name where worker_id = w;   -- name shown when they log in
    end if;
  end loop;
end $$;
