begin;
alter table public.profiles
 add column bio text not null default '' check(length(bio)<=500),
 add column portrait uuid references public.memories on delete set null,
 add column date_format text not null default 'en-GB' check(date_format in ('en-GB','en-US','iso'));
alter table public.couples
 add column started date,
 add column cover uuid references public.memories on delete set null;
alter table public.special_dates
 add column category text not null default 'Milestone' check(category in ('Birthday','Milestone','Anniversary','Other')),
 add column yearly boolean not null default false;
grant update(category,yearly) on public.special_dates to authenticated;
alter table public.journal_entries
 add column mood text check(length(mood)<=40),
 add column attachments uuid[] not null default '{}' check(cardinality(attachments)<=24);
grant update(mood,attachments) on public.journal_entries to authenticated;
create function afterglow_private.check_attachments() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' and pg_trigger_depth()=1 then
   select array(select distinct photo from unnest(new.attachments||array(select m from unnest(old.attachments) m where not afterglow_private.open_memory(m))) photo) into new.attachments;
 end if;
 if exists(select 1 from unnest(new.attachments) m where not exists(select from public.memories where id=m and couple_id=new.couple_id) and (tg_op='INSERT' or not (m=any(old.attachments))))
 then raise exception 'Unavailable photo'; end if;
 return new;
end $$;
create trigger journal_photos before insert or update of attachments on public.journal_entries for each row execute function afterglow_private.check_attachments();
create function afterglow_private.unlink_photo() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update public.journal_entries set attachments=array_remove(attachments,old.id) where old.id=any(attachments);
 return old;
end $$;
create trigger unlink_journal after delete on public.memories for each row execute function afterglow_private.unlink_photo();

create function public.story_profile(display_in text,bio_in text,portrait_in uuid,format_in text,started_in date,cover_in uuid)
returns void language plpgsql security definer set search_path='' as $$
declare c uuid:=afterglow_private.couple();
begin
 if c is null or exists(select from unnest(array[portrait_in,cover_in]) m where m is not null and not exists(select from public.memories where id=m and couple_id=c and mime_type like 'image/%'))
 then raise exception 'Invalid profile'; end if;
 update public.profiles set display_name=display_in,bio=bio_in,portrait=portrait_in,date_format=format_in where id=auth.uid();
 update public.couples set started=started_in,cover=cover_in where id=c;
end $$;
-- delivered_at is the release instant. No cron or client clock is trusted.
alter policy participants on public.letters using(couple_id=(select afterglow_private.couple()) and
 (sender_id=(select auth.uid()) or (recipient_id=(select auth.uid()) and not is_draft and delivered_at<=now())));
create or replace function public.read_letter(letter_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 update public.letters set read_at=now(),delivery_status='read'
 where id=letter_id and recipient_id=auth.uid() and couple_id=afterglow_private.couple() and delivery_status='delivered' and delivered_at<=now();
 if not found then raise exception 'Unavailable letter'; end if;
end $$;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create table afterglow_private.pins(
 album uuid primary key references public.albums on delete cascade,
 digest text not null, failures int not null default 0, retry_at timestamptz);
create table afterglow_private.unlocks(
 album uuid references afterglow_private.pins on delete cascade,
 member uuid not null, sid uuid not null, expires timestamptz not null, primary key(album,member,sid));
revoke all on afterglow_private.pins,afterglow_private.unlocks from public,anon,authenticated;
create function afterglow_private.open_album(a uuid) returns boolean stable language sql security definer set search_path='' as $$
 select not exists(select from afterglow_private.pins where album=a)
 or exists(select from afterglow_private.unlocks where album=a and member=auth.uid() and sid=(auth.jwt()->>'session_id')::uuid and expires>now())
$$;
create function afterglow_private.open_memory(m uuid) returns boolean stable language sql security definer set search_path='' as $$
 select not exists(select from public.album_memories where memory_id=m and not afterglow_private.open_album(album_id))
$$;
create policy guard_albums on public.albums as restrictive to authenticated using(afterglow_private.open_album(id));
create policy guard_memories on public.memories as restrictive to authenticated using(afterglow_private.open_memory(id));
create policy guard_links on public.album_memories as restrictive to authenticated using(afterglow_private.open_album(album_id) and afterglow_private.open_memory(memory_id));
create policy guard_notes on public.memory_notes as restrictive to authenticated using(afterglow_private.open_memory(memory_id));
create policy guard_saved on public.favourites as restrictive to authenticated using(afterglow_private.open_memory(memory_id));
-- A Picker preview is also a media endpoint. Check linked files before preview.
create function public.candidate_visible(file_in text) returns boolean stable language sql security definer set search_path='' as $$
 select afterglow_private.couple() is not null and not exists(
  select from public.memories where couple_id=afterglow_private.couple()
  and drive_file_id=file_in and not afterglow_private.open_memory(id))
$$;
revoke all on function public.candidate_visible(text) from public,anon;
grant execute on function public.candidate_visible(text) to authenticated;
create function public.vault_list() returns table(id uuid,title text,unlocked boolean) stable language sql security definer set search_path='' as $$
 select a.id,a.title,afterglow_private.open_album(a.id) from public.albums a join afterglow_private.pins p on p.album=a.id where a.couple_id=afterglow_private.couple()
$$;
create function public.vault_action(target uuid,operation text,code text default '') returns text language plpgsql security definer set search_path='' as $$
declare c uuid:=afterglow_private.couple(); u uuid:=auth.uid(); s uuid:=(auth.jwt()->>'session_id')::uuid; p afterglow_private.pins;
begin
 if c is null or s is null then raise exception 'Missing session'; end if;
 if operation='lock' then
   delete from afterglow_private.unlocks where member=u and sid=s;
   return 'ok';
 elsif operation='touch' then
   update afterglow_private.unlocks set expires=now()+interval '5 minutes' where member=u and sid=s and expires>now();
   if not found then return 'expired'; end if;
   return 'ok';
 end if;
 perform from public.albums where id=target and couple_id=c for update;
 if not found then raise exception 'Unavailable album'; end if;
 select * into p from afterglow_private.pins where album=target for update;
 if code is null or code !~ '^[0-9]{6,12}$' then return 'Use 6 to 12 digits.'; end if;
 if operation='protect' and p.album is null then
   insert into afterglow_private.pins(album,digest) values(target,extensions.crypt(code,extensions.gen_salt('bf',11)));
   return 'ok';
 end if;
 if p.album is null or operation not in ('unlock','remove') then return 'Album changed. Reload and retry.'; end if;
 if p.retry_at>now() then return 'Too many attempts. Try again in 15 minutes.'; end if;
 if extensions.crypt(code,p.digest)<>p.digest then
   update afterglow_private.pins set failures=(failures+1)%5,retry_at=case when failures>=4 then now()+interval '15 minutes' end where album=target;
   return 'Incorrect PIN.';
 end if;
 if operation='remove' then delete from afterglow_private.pins where album=target; return 'ok'; end if;
 update afterglow_private.pins set failures=0,retry_at=null where album=target;
 delete from afterglow_private.unlocks where expires<=now();
 insert into afterglow_private.unlocks values(target,u,s,now()+interval '5 minutes') on conflict(album,member,sid) do update set expires=excluded.expires;
 return 'ok';
end $$;
revoke all on function public.vault_action(uuid,text,text),public.vault_list(),public.story_profile(text,text,uuid,text,date,uuid) from public,anon;
grant execute on function public.vault_action(uuid,text,text),public.vault_list(),public.story_profile(text,text,uuid,text,date,uuid) to authenticated;
commit;
