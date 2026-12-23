begin;
create table public.soundtracks(
 couple_id uuid not null references public.couples(id) on delete cascade,
 id text not null,
 metadata jsonb not null,
 drive_file_id text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 primary key(couple_id,id),
 unique(couple_id,drive_file_id)
);
create unique index soundtrack_hash on public.soundtracks(couple_id,(metadata->'file'->>'hash'));
create table public.soundtrack_cues(
 id uuid primary key default gen_random_uuid(),
 couple_id uuid not null references public.couples(id) on delete cascade,
 memory_id uuid unique,
 album_id uuid unique,
 track_id text,
 profile jsonb not null,
 method text not null check(method in ('manual','auto','mood','off','none','album')),
 manual_override boolean generated always as (method in ('manual','mood','off','none')) stored,
 start_seconds double precision not null default 0 check(start_seconds>=0),
 end_seconds double precision check(end_seconds>start_seconds),
 continuous boolean not null default false,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(num_nonnulls(memory_id,album_id)=1),
 foreign key(couple_id,track_id) references public.soundtracks(couple_id,id),
 foreign key(couple_id,memory_id) references public.memories(couple_id,id) on delete cascade,
 foreign key(couple_id,album_id) references public.albums(couple_id,id) on delete cascade
);
create index soundtrack_by_track on public.soundtrack_cues(couple_id,track_id);
alter table public.soundtracks enable row level security;
alter table public.soundtrack_cues enable row level security;
revoke all on public.soundtracks, public.soundtrack_cues from public, anon, authenticated;
grant select,insert,update,delete on public.soundtracks,public.soundtrack_cues to service_role;
grant select on public.soundtrack_cues to authenticated;
create policy visible_cues on public.soundtrack_cues for select to authenticated using (
 exists(select 1 from public.memories m where m.id=memory_id)
 or exists(select 1 from public.albums a where a.id=album_id)
);
commit;

