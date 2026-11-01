-- ShiftLex · demo data · a migration (applied after the schema). NEVER edit after deploying — add a new migration.
-- A grill restaurant group: branches A, B, C (each its own UAB), 9 stations each, 2 workers per station.
-- All names and companies are fictional.

insert into companies (name, code) values
  ('UAB [Company A]', '300000001'),
  ('UAB [Company B]', '300000002'),
  ('UAB [Company C]', '300000003');

insert into branches (letter, name, company_id)
select l, 'Branch ' || l, c.id from (values ('A','300000001'),('B','300000002'),('C','300000003')) v(l, code)
join companies c on c.code = v.code;

-- stations (same 9 in every branch)
insert into stations (branch_id, code, name, sort)
select b.id, s.code, s.name, s.sort from branches b
cross join (values ('GR','Grill',1),('FR','Potato fryer',2),('BU','Burger',3),('SA','Salad',4),('MP','Meat preparation',5),
                   ('PR','Preparation',6),('DW','Dishwashing',7),('BA','Bar',8),('AD','Administrator',9)) s(code, name, sort);

-- workers: seq 1..18 per branch, pairs per station; slot 1 = long week in even ISO weeks (week 44)
with names(letter, seq, full_name, station_code, slot) as (values
 ('A',1,'Tadas V.','GR',1),('A',2,'Rūta K.','GR',2),('A',3,'Darius R.','FR',1),('A',4,'Monika L.','FR',2),
 ('A',5,'Ona M.','BU',1),('A',6,'Simas P.','BU',2),('A',7,'Aistė J.','SA',1),('A',8,'Karina V.','SA',2),
 ('A',9,'Mindaugas S.','MP',1),('A',10,'Oleh T.','MP',2),('A',11,'Edita B.','PR',1),('A',12,'Ruslan K.','PR',2),
 ('A',13,'Vytas G.','DW',1),('A',14,'Nadia P.','DW',2),('A',15,'Laura D.','BA',1),('A',16,'Jokūbas M.','BA',2),
 ('A',17,'Inga R.','AD',1),('A',18,'Tomas Ž.','AD',2),
 ('B',1,'Jonas P.','GR',1),('B',2,'Eglė S.','GR',2),('B',3,'Lina V.','FR',1),('B',4,'Paulius D.','FR',2),
 ('B',5,'Tomas V.','BU',1),('B',6,'Lukas M.','BU',2),('B',7,'Ieva R.','SA',1),('B',8,'Ugnė B.','SA',2),
 ('B',9,'Omar K.','MP',1),('B',10,'Taras B.','MP',2),('B',11,'Dovydas K.','PR',1),('B',12,'Svetlana P.','PR',2),
 ('B',13,'Mantas J.','DW',1),('B',14,'Agnė L.','DW',2),('B',15,'Karolis M.','BA',1),('B',16,'Rokas N.','BA',2),
 ('B',17,'Gintarė D.','AD',1),('B',18,'Neringa V.','AD',2),
 ('C',1,'Giedrius N.','GR',1),('C',2,'Marius L.','GR',2),('C',3,'Eimantas K.','FR',1),('C',4,'Rita S.','FR',2),
 ('C',5,'Kęstutis B.','BU',1),('C',6,'Viktorija T.','BU',2),('C',7,'Dalia M.','SA',1),('C',8,'Emilija R.','SA',2),
 ('C',9,'Arnas P.','MP',1),('C',10,'Yusuf A.','MP',2),('C',11,'Vaida L.','PR',1),('C',12,'Olena H.','PR',2),
 ('C',13,'Saulius D.','DW',1),('C',14,'Ana C.','DW',2),('C',15,'Paulina J.','BA',1),('C',16,'Matas K.','BA',2),
 ('C',17,'Rimantas V.','AD',1),('C',18,'Greta Š.','AD',2))
insert into workers (branch_id, seq, full_name, station_id, pair_slot, citizenship, permit_expires)
select b.id, n.seq, n.full_name, s.id, n.slot,
       case when n.full_name in ('Omar K.','Taras B.','Svetlana P.','Oleh T.','Ruslan K.','Nadia P.','Yusuf A.','Olena H.','Ana C.') then 'NONEU' else 'EU' end,
       case n.full_name when 'Svetlana P.' then date '2026-11-05' when 'Omar K.' then date '2026-12-10' when 'Taras B.' then date '2027-02-20' else null end
from names n join branches b on b.letter = n.letter join stations s on s.branch_id = b.id and s.code = n.station_code;

-- shifts for week 44 (26 Oct – 1 Nov 2026) from the 4/3 rotation; later weeks are generated in the website (step 2)
-- slot 1: even week Mon–Thu, odd week Mon–Wed · slot 2: even week Fri–Sun, odd week Thu–Sun
insert into shifts (station_id, worker_id, day, rate)
select w.station_id, w.id, d::date,
       case when d::date in (date '2026-11-01', date '2026-11-02') then 2.0 else 1.0 end
from workers w
cross join generate_series(date '2026-10-26', date '2026-11-01', interval '1 day') d
where (
  (w.pair_slot = 1 and extract(week from d)::int % 2 = 0 and extract(isodow from d) between 1 and 4) or
  (w.pair_slot = 1 and extract(week from d)::int % 2 = 1 and extract(isodow from d) between 1 and 3) or
  (w.pair_slot = 2 and extract(week from d)::int % 2 = 0 and extract(isodow from d) between 5 and 7) or
  (w.pair_slot = 2 and extract(week from d)::int % 2 = 1 and extract(isodow from d) between 4 and 7)
);

-- Nobody is sick yet: in the demo, Jonas P. (B-001) and Eimantas K. (C-003) report sick for Thu 29 Oct themselves (step 4).

-- test phone numbers (fake, +370 600 + branch + number) — SMS is only logged, never sent
update workers w set phone = '+370600' || b.letter || lpad(w.seq::text, 3, '0') from branches b where b.id = w.branch_id;
-- who can also work another station (used to rank cover candidates)
update workers set trained = '{GR}' where full_name = 'Lukas M.';
update workers set trained = '{BU}' where full_name = 'Jonas P.';

-- settings: default timers; the demo clock starts on Wed 28 Oct 2026 08:00 (Vilnius)
insert into settings (id, demo_now) values (1, timestamptz '2026-10-28 08:00+02');

-- week 44 was announced on Mon 19 Oct (7 days ahead, Art. 115(2)) in every branch
insert into schedule_weeks (branch_id, week_start, generated_at, published_at)
select id, date '2026-10-26', timestamptz '2026-10-19 09:00+03', timestamptz '2026-10-19 09:00+03' from branches;

-- the 5 demo logins, password demo-demo (stored only as a bcrypt hash)
insert into users (email, password_hash)
select e, crypt('demo-demo', gen_salt('bf'))
from unnest(array['egle@demo.shiftlex.lt', 'rasa@demo.shiftlex.lt', 'asta@demo.shiftlex.lt', 'tomas@demo.shiftlex.lt', 'andrius@demo.shiftlex.lt']) e;

insert into profiles (user_id, role, branch_id, worker_id, full_name, phone)
select u.id, p.role, b.id, w.id, p.full_name, p.phone
from (values ('egle@demo.shiftlex.lt',    'worker',  'B', 'B-002', 'Eglė S.',    null),
             ('rasa@demo.shiftlex.lt',    'manager', 'A', null,    'Rasa J.',    '+370600M0A'),
             ('asta@demo.shiftlex.lt',    'manager', 'B', null,    'Asta R.',    '+370600M0B'),
             ('tomas@demo.shiftlex.lt',   'manager', 'C', null,    'Tomas G.',   '+370600M0C'),
             ('andrius@demo.shiftlex.lt', 'gm',      null, null,   'Andrius K.', '+370600GM0')) p(email, role, letter, worker_code, full_name, phone)
join users u on u.email = p.email
left join branches b on b.letter = p.letter
left join v_workers w on w.code = p.worker_code;

-- every other worker can log in with their code: b-001@demo.shiftlex.lt (Jonas P.), b-004@… (Paulius D.), c-004@… (Rita S.)
insert into users (email, password_hash)
select lower(code) || '@demo.shiftlex.lt', crypt('demo-demo', gen_salt('bf')) from v_workers where code <> 'B-002';
insert into profiles (user_id, role, branch_id, worker_id, full_name)
select u.id, 'worker', w.branch_id, w.id, w.full_name
from v_workers w join users u on u.email = lower(w.code) || '@demo.shiftlex.lt';

-- the system itself: does the automatic steps (reminders, auto-offers, expiry). It cannot log in (random password).
insert into users (id, email, password_hash) values ('00000000-0000-0000-0000-000000000001', 'system@shiftlex.local', crypt(gen_random_uuid()::text, gen_salt('bf')));
insert into profiles (user_id, role, full_name) values ('00000000-0000-0000-0000-000000000001', 'gm', 'ShiftLex (automatic)');
