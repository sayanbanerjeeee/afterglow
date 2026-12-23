-- Run as project administrator in the SQL editor, after creating both Auth users.
-- Edit only this local copy. Never commit real email addresses.
do $$
declare
  first_email text := lower(trim('sayan@example.invalid'));
  second_email text := lower(trim('bhumika@example.invalid'));
  first_user uuid;
  second_user uuid;
  shared_id uuid;
begin
  if first_email=second_email or first_email like '%@example.invalid' or second_email like '%@example.invalid' then
    raise exception 'Supply two distinct authorised addresses';
  end if;
  select id into strict first_user from auth.users where lower(email)=first_email and email_confirmed_at is not null;
  select id into strict second_user from auth.users where lower(email)=second_email and email_confirmed_at is not null;
  if exists(select 1 from public.couple_members where user_id in (first_user,second_user)) then
    raise exception 'Already provisioned. Check existing membership instead of overwriting it.';
  end if;
  insert into public.profiles(id,email,display_name) values
    (first_user,first_email,'Sayan'),(second_user,second_email,'Bhumika');
  insert into public.couples(name) values('Sayan & Bhumika') returning id into shared_id;
  insert into public.couple_members(couple_id,user_id,slot) values
    (shared_id,first_user,1),(shared_id,second_user,2);
end $$;
