begin;
-- Only the server may bind an authorised Drive object to a gallery record.
alter table public.memories
 add column drive_account text,
 add column drive_name text,
 add column drive_modified_at timestamptz,
 add column drive_checksum text,
 add column drive_status text check(drive_status in ('ready','missing','trashed','unsupported','duplicate')),
 add column drive_synced_at timestamptz,
 add column drive_metadata jsonb;
create index drive_hash on public.memories(couple_id,drive_checksum);
create unique index unique_ready_content on public.memories(couple_id,drive_checksum)
 where drive_status='ready' and drive_checksum is not null;
revoke insert on public.memories from authenticated;
grant insert(id,couple_id,uploader_id,title,description,story,capture_date,location,mime_type,width,height,duration_seconds,file_size,tags,thumbnail_ref,is_vault) on public.memories to authenticated;
-- Pre-migration Drive IDs were user-supplied and unverified. Do not grant
-- access through those IDs. Preserve them for an explicit Picker re-import.
alter table public.memories add column legacy_drive_id text;
update public.memories set legacy_drive_id=drive_file_id,drive_file_id=null where drive_file_id is not null;
alter table public.drive_connections
 add constraint one_drive_per_couple unique(couple_id),
 add column account_email text,
 add column sealed_credentials text,
 add column folders jsonb,
 add column page_token text,
 add column last_sync timestamptz,
 add column revision uuid not null default gen_random_uuid();
revoke all on public.drive_connections from authenticated,anon,public;
grant select(id,couple_id,user_id,folder_id,connected_at,last_sync) on public.drive_connections to authenticated;

-- Sessions are opaque, user-bound and expiring. Never expose the Google URL.
create table public.drive_uploads (
 id uuid primary key default gen_random_uuid(),
 couple_id uuid not null,user_id uuid not null,revision uuid not null,
 foreign key(couple_id,user_id) references public.couple_members(couple_id,user_id) on delete cascade,
 drive_id text not null unique, mime_type text not null,file_size bigint not null check(file_size>0),
 checksum text not null, sealed_url text not null, is_vault boolean not null,
 metadata jsonb not null,created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '6 days',
 unique(couple_id,checksum)
);
alter table public.drive_uploads enable row level security;
revoke all on public.drive_uploads from public,anon,authenticated;
grant select,insert,update,delete on public.drive_uploads,public.drive_connections,public.memories to service_role;
commit;
