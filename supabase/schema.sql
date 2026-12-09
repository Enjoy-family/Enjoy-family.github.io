-- =====================================================================
-- Application Famille Durand — base de données (module Repas)
-- À coller une seule fois dans Supabase : SQL Editor → New query → Run
-- =====================================================================

-- 1. Membres de la famille autorisés (seuls ces e-mails voient les données)
create table if not exists public.membres (
  email  text primary key,
  prenom text not null
);

-- >>> Mets ici les adresses e-mail de chacun (une ligne par personne) <<<
insert into public.membres (email, prenom) values
  ('ronan.durand@gmail.com', 'Ronan')
  -- ,('adresse.de.christine@exemple.fr', 'Christine')
  -- ,('adresse.de.juliette@exemple.fr',  'Juliette')
  -- ,('adresse.de.perrine@exemple.fr',   'Perrine')
  -- ,('adresse.de.mael@exemple.fr',      'Maël')
on conflict (email) do update set prenom = excluded.prenom;

-- Est-ce que la personne connectée fait partie de la famille ?
create or replace function public.est_membre()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.membres
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- 2. Carnet de recettes
create table if not exists public.recettes (
  id          uuid primary key default gen_random_uuid(),
  nom         text not null,
  ingredients text[] not null default '{}',
  tags        text[] not null default '{}',
  note        text not null default '',
  cree_par    text default (auth.jwt() ->> 'email'),
  created_at  timestamptz not null default now()
);

-- 3. Planning des repas (une ligne par jour et par moment)
create table if not exists public.repas (
  jour       date not null,
  moment     text not null check (moment in ('midi','soir')),
  texte      text not null,
  note       text not null default '',
  maj_par    text default (auth.jwt() ->> 'email'),
  updated_at timestamptz not null default now(),
  primary key (jour, moment)
);

-- 4. Liste de courses
create table if not exists public.courses (
  id         uuid primary key default gen_random_uuid(),
  label      text not null,
  fait       boolean not null default false,
  cree_par   text default (auth.jwt() ->> 'email'),
  created_at timestamptz not null default now()
);

-- 5. Sécurité : seules les personnes de la liste "membres" lisent et écrivent
alter table public.membres  enable row level security;
alter table public.recettes enable row level security;
alter table public.repas    enable row level security;
alter table public.courses  enable row level security;

drop policy if exists "famille lit membres" on public.membres;
create policy "famille lit membres" on public.membres
  for select to authenticated using (public.est_membre());

drop policy if exists "famille recettes" on public.recettes;
create policy "famille recettes" on public.recettes
  for all to authenticated using (public.est_membre()) with check (public.est_membre());

drop policy if exists "famille repas" on public.repas;
create policy "famille repas" on public.repas
  for all to authenticated using (public.est_membre()) with check (public.est_membre());

drop policy if exists "famille courses" on public.courses;
create policy "famille courses" on public.courses
  for all to authenticated using (public.est_membre()) with check (public.est_membre());

grant execute on function public.est_membre() to authenticated;
grant select on public.membres to authenticated;
grant select, insert, update, delete on public.recettes, public.repas, public.courses to authenticated;

-- 6. Mises à jour en direct (quand quelqu'un coche un article, les autres le voient)
do $$
begin
  begin alter publication supabase_realtime add table public.recettes; exception when others then null; end;
  begin alter publication supabase_realtime add table public.repas;    exception when others then null; end;
  begin alter publication supabase_realtime add table public.courses;  exception when others then null; end;
end $$;
