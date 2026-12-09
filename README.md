# À la maison — Famille Durand

Application familiale : repas (planning, recettes, courses), et bientôt livres & écrans, garanties, travaux & astuces.

- Site : https://enjoy-family.github.io (GitHub Pages)
- Données et connexion : Supabase, projet `famille-durand` (organisation « Famille Durand »)
- Connexion par lien envoyé par e-mail ; seules les adresses listées dans la table `membres` ont accès.
- Installable sur téléphone : « Ajouter à l'écran d'accueil ».

## Fichiers
- `index.html`, `style.css`, `app.js` : l'application
- `config.js` : URL du projet Supabase et clé publique (publishable)
- `supabase/schema.sql` : tables et règles de sécurité, à exécuter dans le SQL Editor de Supabase
- `manifest.webmanifest`, `sw.js`, `icone-*.png` : installation comme une appli

## Ajouter un membre de la famille
Dans Supabase → SQL Editor :
```sql
insert into public.membres (email, prenom) values ('adresse@exemple.fr', 'Prénom');
```
