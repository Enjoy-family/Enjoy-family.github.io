-- =====================================================================
-- Seules les adresses de la table "membres" peuvent créer un compte.
-- À coller une fois dans Supabase : SQL Editor → New query → Run
-- =====================================================================
create or replace function public.inscription_famille_seulement()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.membres where lower(email) = lower(new.email)) then
    raise exception 'Adresse hors famille : %', new.email;
  end if;
  return new;
end;
$$;

drop trigger if exists inscription_famille_seulement on auth.users;
create trigger inscription_famille_seulement
  before insert on auth.users
  for each row execute function public.inscription_famille_seulement();
