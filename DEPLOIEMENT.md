# Déployer X_Exam (Supabase + Render + Vercel, offres gratuites)

## 1. Supabase (base de données)
1. Projet `x-exam` > bouton **Connect** > **Session pooler** (obligatoire : Render gratuit n'a pas d'IPv6, la connexion directe échouera).
2. Copiez l'URI, remplacez `[YOUR-PASSWORD]` par le mot de passe de la base (Settings > Database > Reset password si perdu).

## 2. Render (API)
1. New > **Blueprint** > choisir le dépôt `Mrx226-code/x-exam` (lit `render.yaml`).
2. Renseigner `DATABASE_URL` (URI Supabase) et `FRONTEND_URL` (laisser vide au début, à remplir après Vercel). `SECRET_KEY` est générée automatiquement.
3. Vérifier `https://<api>.onrender.com/health` → `{"status":"ok"}`, puis `/docs`.

## 3. Vercel (frontend)
1. Add New Project > dépôt `x-exam` > **Root Directory : `frontend`** (Framework : Vite).
2. Variable `VITE_API_URL` = URL Render (sans `/` final) > Deploy.
3. Retourner dans Render et mettre `FRONTEND_URL` = URL Vercel > Redeploy (CORS).

## Limites des offres gratuites
- Render gratuit : l'API s'endort après ~15 min d'inactivité (premier appel lent, ~50 s).
- Supabase gratuit : projet mis en pause après ~1 semaine d'inactivité.

## Mise à jour
`git push` sur `main` : Render et Vercel redéploient automatiquement.
