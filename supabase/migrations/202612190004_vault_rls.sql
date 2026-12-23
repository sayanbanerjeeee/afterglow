begin;
-- These tables are used only by owner-run vault functions. Keep default-deny
-- RLS in addition to the existing revocations, even if grants change later.
alter table afterglow_private.pins enable row level security;
alter table afterglow_private.unlocks enable row level security;
commit;

