-- =====================================================================
-- Module Livres : bibliothèque de la famille + avis de chacun
-- =====================================================================
create table if not exists public.livres (
  id          uuid primary key default gen_random_uuid(),
  gid         text unique,                       -- identifiant Google Books
  titre       text not null,
  auteurs     text[] not null default '{}',
  annee       text not null default '',
  couverture  text not null default '',
  description text not null default '',
  a_la_maison boolean not null default false,
  ajoute_par  text default (auth.jwt() ->> 'email'),
  created_at  timestamptz not null default now()
);

create table if not exists public.livres_avis (
  livre_id    uuid not null references public.livres(id) on delete cascade,
  email       text not null default (auth.jwt() ->> 'email'),
  statut      text check (statut in ('envie','en_cours','lu')),
  note        int check (note between 1 and 5),
  commentaire text not null default '',
  updated_at  timestamptz not null default now(),
  primary key (livre_id, email)
);

alter table public.livres      enable row level security;
alter table public.livres_avis enable row level security;

drop policy if exists "famille livres" on public.livres;
create policy "famille livres" on public.livres
  for all to authenticated using (public.est_membre()) with check (public.est_membre());

-- Tout le monde (de la famille) lit les avis ; chacun n'écrit que les siens
drop policy if exists "famille lit avis" on public.livres_avis;
create policy "famille lit avis" on public.livres_avis
  for select to authenticated using (public.est_membre());
drop policy if exists "chacun ses avis" on public.livres_avis;
create policy "chacun ses avis" on public.livres_avis
  for all to authenticated
  using (public.est_membre() and lower(email) = lower(auth.jwt() ->> 'email'))
  with check (public.est_membre() and lower(email) = lower(auth.jwt() ->> 'email'));

grant select, insert, update, delete on public.livres, public.livres_avis to authenticated;

do $$
begin
  begin alter publication supabase_realtime add table public.livres;      exception when others then null; end;
  begin alter publication supabase_realtime add table public.livres_avis; exception when others then null; end;
end $$;
