-- The three demo companies get names that are clearly made up. They were the placeholders "UAB [Company A]" …,
-- which looked like a template nobody had filled in. Only the demonstration group is touched: a restaurant group
-- that signed up keeps its own company names. The company codes (300000001 …) were made up already.
-- A migration: NEVER edit after it has been applied — add a new migration instead.
update companies c set name = v.new_name
from (values ('UAB [Company A]', 'UAB Demo Kitchen A'),
             ('UAB [Company B]', 'UAB Demo Kitchen B'),
             ('UAB [Company C]', 'UAB Demo Kitchen C')) v(old_name, new_name)
where c.name = v.old_name and c.group_id in (select id from groups where is_demo);
