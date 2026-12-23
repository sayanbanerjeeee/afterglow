begin;
create schema if not exists afterglow_private;
revoke all on schema afterglow_private from public,anon,authenticated;
grant usage on schema afterglow_private to authenticated;

create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 email text not null unique check(email=lower(trim(email)) and email like '%@%'),
 display_name text not null check(length(trim(display_name)) between 1 and 60)
);
create table public.couples (
 id uuid primary key default gen_random_uuid(), name text not null default 'Afterglow'
);
create table public.couple_members (
 id uuid primary key default gen_random_uuid(),
 couple_id uuid not null references public.couples on delete cascade,
 user_id uuid not null unique references public.profiles on delete cascade,
 slot smallint not null check(slot in (1,2)), unique(couple_id,slot),unique(couple_id,user_id)
);

-- Only an administrator can provision a profile or membership. Compare with
-- the live, confirmed Auth address so a changed address loses access immediately.
create function afterglow_private.couple() returns uuid language sql stable
security definer set search_path='' as $$
 select cm.couple_id from public.couple_members cm
 join public.profiles p on p.id=cm.user_id
 join auth.users u on u.id=p.id and lower(u.email)=p.email
 where cm.user_id=auth.uid() and u.email_confirmed_at is not null
$$;
revoke all on function afterglow_private.couple() from public,anon;
grant execute on function afterglow_private.couple() to authenticated;

create table public.memories (
 id uuid primary key default gen_random_uuid(),
 couple_id uuid not null references public.couples on delete cascade,
 uploader_id uuid not null default auth.uid(),
 drive_file_id text, title text not null check(length(trim(title)) between 1 and 150),
 description text not null default '', story text not null default '',
 capture_date date not null, uploaded_at timestamptz not null default now(),
 location text not null default '', mime_type text not null check(mime_type ~ '^(image|video)/'),
 width integer not null check(width>0), height integer not null check(height>0),
 duration_seconds numeric check(duration_seconds>=0),file_size bigint check(file_size>=0),
 tags text[] not null default '{}',thumbnail_ref text,
 is_vault boolean not null default false,
 foreign key(couple_id,uploader_id) references public.couple_members(couple_id,user_id),
 unique(couple_id,id),unique(couple_id,drive_file_id)
);
create index memories_by_date on public.memories(couple_id,capture_date desc);
create index memories_tags on public.memories using gin(tags);
create index memories_uploader on public.memories(couple_id,uploader_id);
create table public.albums (
 id uuid primary key default gen_random_uuid(),couple_id uuid not null references public.couples on delete cascade,
 title text not null check(length(trim(title)) between 1 and 90),description text not null default '',
 cover_id uuid,unique(couple_id,id),
 foreign key(couple_id,cover_id) references public.memories(couple_id,id) on delete set null (cover_id)
);
create table public.album_memories (
 id uuid primary key default gen_random_uuid(),couple_id uuid not null,album_id uuid not null,memory_id uuid not null,
 foreign key(couple_id,album_id) references public.albums(couple_id,id) on delete cascade,
 foreign key(couple_id,memory_id) references public.memories(couple_id,id) on delete cascade,
 unique(album_id,memory_id)
);
create index album_memory_reverse on public.album_memories(memory_id);
create table public.favourites (
 id uuid primary key default gen_random_uuid(),couple_id uuid not null,user_id uuid not null default auth.uid(),memory_id uuid not null,
 foreign key(couple_id,user_id) references public.couple_members(couple_id,user_id) on delete cascade,
 foreign key(couple_id,memory_id) references public.memories(couple_id,id) on delete cascade,
 unique(user_id,memory_id)
);
create index favourites_memory on public.favourites(memory_id);
create table public.memory_notes (
 id uuid primary key default gen_random_uuid(),couple_id uuid not null,author_id uuid not null default auth.uid(),memory_id uuid not null,
 body text not null check(length(trim(body)) between 1 and 600),
 foreign key(couple_id,author_id) references public.couple_members(couple_id,user_id),
 foreign key(couple_id,memory_id) references public.memories(couple_id,id) on delete cascade
);
create index notes_by_memory on public.memory_notes(memory_id);
create table public.letters (
 id uuid primary key default gen_random_uuid(),couple_id uuid not null references public.couples on delete cascade,
 sender_id uuid not null default auth.uid(),recipient_id uuid not null,
 title text not null,body text not null,entry_date date not null default current_date,
 is_draft boolean not null default true,delivery_status text not null default 'draft',
 delivered_at timestamptz,read_at timestamptz,
 foreign key(couple_id,sender_id) references public.couple_members(couple_id,user_id),
 foreign key(couple_id,recipient_id) references public.couple_members(couple_id,user_id),
 check(sender_id<>recipient_id),
 check((is_draft and delivery_status='draft' and delivered_at is null and read_at is null)
 or (not is_draft and delivery_status='delivered' and delivered_at is not null and read_at is null)
 or (not is_draft and delivery_status='read' and delivered_at is not null and read_at is not null))
);
create index letters_inbox on public.letters(recipient_id,delivery_status);
create index letters_outbox on public.letters(sender_id,entry_date desc);
create table public.journal_entries (
 id uuid primary key default gen_random_uuid(),couple_id uuid not null references public.couples on delete cascade,
 author_id uuid not null default auth.uid(),title text not null,body text not null,entry_date date not null,
 foreign key(couple_id,author_id) references public.couple_members(couple_id,user_id)
);
create table public.special_dates (
 id uuid primary key default gen_random_uuid(),couple_id uuid not null references public.couples on delete cascade,
 author_id uuid not null default auth.uid(),title text not null,body text not null default '',entry_date date not null,
 foreign key(couple_id,author_id) references public.couple_members(couple_id,user_id)
);
create table public.timeline_events (
 id uuid primary key default gen_random_uuid(),couple_id uuid not null references public.couples on delete cascade,
 author_id uuid not null default auth.uid(),title text not null,body text not null default '',entry_date date not null,
 foreign key(couple_id,author_id) references public.couple_members(couple_id,user_id)
);
create index journal_dates on public.journal_entries(couple_id,entry_date desc);
create index special_dates_by_day on public.special_dates(couple_id,entry_date);
create index timeline_dates on public.timeline_events(couple_id,entry_date desc);
-- Connection identifiers only. Never store OAuth tokens in the exposed schema.
create table public.drive_connections (
 id uuid primary key default gen_random_uuid(), couple_id uuid not null, user_id uuid not null unique,
 provider_account_id text not null,folder_id text,connected_at timestamptz not null default now(),
 foreign key(couple_id,user_id) references public.couple_members(couple_id,user_id) on delete cascade
);

create function afterglow_private.touch() returns trigger language plpgsql set search_path='' as $$
begin new.updated_at=now(); return new; end $$;
do $$
declare t text;
begin
 foreach t in array array['profiles','couples','couple_members','memories','albums','album_memories','favourites','memory_notes','letters','journal_entries','special_dates','timeline_events','drive_connections'] loop
 execute format('alter table public.%I add created_at timestamptz not null default now(), add updated_at timestamptz not null default now()',t);
 execute format('create trigger stamp before update on public.%I for each row execute function afterglow_private.touch()',t);
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant select on public.%I to authenticated',t);
 end loop;
 foreach t in array array['memories','memory_notes','journal_entries','special_dates','timeline_events'] loop
 execute format('grant insert,delete on public.%I to authenticated',t);
 execute format('create policy shared_read on public.%I for select to authenticated using (couple_id=(select afterglow_private.couple()))',t);
 execute format('create policy own_create on public.%I for insert to authenticated with check (couple_id=(select afterglow_private.couple()) and %I=(select auth.uid()))',t,case when t='memories' then 'uploader_id' else 'author_id' end);
 if t='memories' then
 execute 'grant update(title,description,capture_date,story,location,tags,is_vault) on public.memories to authenticated';
 execute 'create policy shared_edit on public.memories for update to authenticated using(couple_id=(select afterglow_private.couple())) with check(couple_id=(select afterglow_private.couple()))';
 execute 'create policy shared_delete on public.memories for delete to authenticated using(couple_id=(select afterglow_private.couple()))';
 else
 if t='memory_notes' then grant update(body) on public.memory_notes to authenticated;
 else execute format('grant update(title,body,entry_date) on public.%I to authenticated',t); end if;
 execute format('create policy own_edit on public.%I for update to authenticated using(couple_id=(select afterglow_private.couple()) and author_id=(select auth.uid())) with check(couple_id=(select afterglow_private.couple()) and author_id=(select auth.uid()))',t);
 execute format('create policy own_delete on public.%I for delete to authenticated using(couple_id=(select afterglow_private.couple()) and author_id=(select auth.uid()))',t);
 end if;
 end loop;
end $$;
create policy members on public.couple_members for select to authenticated using(couple_id=(select afterglow_private.couple()));
create policy own_couple on public.couples for select to authenticated using(id=(select afterglow_private.couple()));
create policy partners on public.profiles for select to authenticated using(id in (select user_id from public.couple_members));
grant update(display_name) on public.profiles to authenticated;
create policy own_profile on public.profiles for update to authenticated using(id=(select auth.uid()) and (select afterglow_private.couple()) is not null);
grant insert,update,delete on public.albums,public.album_memories to authenticated;
create policy shared_albums on public.albums to authenticated using(couple_id=(select afterglow_private.couple())) with check(couple_id=(select afterglow_private.couple()));
create policy shared_links on public.album_memories to authenticated using(couple_id=(select afterglow_private.couple())) with check(couple_id=(select afterglow_private.couple()));
grant insert,delete on public.favourites to authenticated;
create policy personal on public.favourites to authenticated using(user_id=(select auth.uid()) and couple_id=(select afterglow_private.couple())) with check(user_id=(select auth.uid()) and couple_id=(select afterglow_private.couple()));
create policy owner_only on public.drive_connections for select to authenticated using(user_id=(select auth.uid()) and couple_id=(select afterglow_private.couple()));
grant insert,delete,update(title,body,entry_date,is_draft,delivery_status,delivered_at) on public.letters to authenticated;
create policy participants on public.letters for select to authenticated using(couple_id=(select afterglow_private.couple()) and (sender_id=(select auth.uid()) or (recipient_id=(select auth.uid()) and not is_draft)));
create policy write_letter on public.letters for insert to authenticated with check(couple_id=(select afterglow_private.couple()) and sender_id=(select auth.uid()) and read_at is null);
create policy edit_draft on public.letters for update to authenticated using(couple_id=(select afterglow_private.couple()) and sender_id=(select auth.uid()) and is_draft) with check(couple_id=(select afterglow_private.couple()) and sender_id=(select auth.uid()) and read_at is null);
create policy delete_draft on public.letters for delete to authenticated using(couple_id=(select afterglow_private.couple()) and sender_id=(select auth.uid()) and is_draft);

create function public.read_letter(letter_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 update public.letters set read_at=now(),delivery_status='read'
 where id=letter_id and recipient_id=auth.uid() and couple_id=afterglow_private.couple() and delivery_status='delivered';
 if not found then raise exception 'Unavailable letter'; end if;
end $$;

-- Save the album and replace its membership as one transaction.
create function public.save_album(album_id_in uuid,title_in text,description_in text,cover_in uuid,ids_in uuid[]) returns void language plpgsql security invoker set search_path='' as $$
begin
 if cover_in is not null and not (cover_in=any(ids_in)) then raise exception 'Invalid cover';end if;
 insert into public.albums(id,couple_id,title,description,cover_id) values(album_id_in,afterglow_private.couple(),title_in,description_in,cover_in)
 on conflict(id) do update set title=excluded.title,description=excluded.description,cover_id=excluded.cover_id;
 delete from public.album_memories where album_id=album_id_in and not(memory_id=any(ids_in));
 insert into public.album_memories(album_id,memory_id,couple_id)
 select album_id_in,m,afterglow_private.couple() from unnest(ids_in) m on conflict do nothing;
end $$;
revoke all on function public.read_letter(uuid),public.save_album(uuid,text,text,uuid,uuid[]) from public,anon;
grant execute on function public.read_letter(uuid),public.save_album(uuid,text,text,uuid,uuid[]) to authenticated;
commit;
