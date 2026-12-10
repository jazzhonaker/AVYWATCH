# AVYWATCH

Avalanche conditions for the Central Oregon Cascades: the official forecast on a 3D topo map, problem terrain, mountain weather and avalanche education.

AVYWATCH is an independent tool, not the official forecast. Forecast data comes from the Central Oregon Avalanche Center via avalanche.org.

## What's in phase 1

- **Forecast:** live zones, danger ratings by elevation, bottom line, discussion and avalanche problems from avalanche.org
- **3D map:** real terrain (AWS Terrain Tiles), blue-gray topo base (OpenTopoMap), and three overlays computed in the browser from elevation data:
  - **Danger:** each zone colored by its rating for every pixel's elevation band
  - **Problems:** slopes of 30°+ matching the aspects and elevations of today's problems
  - **Slope:** slope-angle shading
- **Weather:** National Weather Service point forecasts for mountain locations
- **Avalanche info** and **About & safety** pages

## Phase 2 (accounts and observations)

- **Sign in** with an emailed link (no passwords), and **profiles** with photo, bio, training and activities
- **Observations:** map pins, time filter (24 hours to all season), report list, photos, live updates
- **Weak layer timelines,** managed by moderators

Phases 3–4 add community groups, verified certifications, moderation, the trip planner and emergency contacts.

### Setting up Supabase

1. In Supabase, open **SQL Editor → New query**, paste everything in `supabase/schema.sql`, and click **Run**.
2. In Supabase, open **Authentication → URL Configuration**. Set **Site URL** to `https://avywatch.netlify.app` and add `https://avywatch.netlify.app/**` under **Redirect URLs**.
3. In Supabase, open **Project Settings → API** and copy the **Project URL** and the **anon public** key.
4. In Netlify, open **Project configuration → Environment variables** and add:
   - `VITE_SUPABASE_URL` = the Project URL
   - `VITE_SUPABASE_ANON_KEY` = the anon public key
5. In Netlify, redeploy (**Deploys → Trigger deploy → Deploy site**).
6. Sign in on the site once, then make yourself a moderator by running this in the SQL Editor (with your email):
   `insert into public.admins (user_id) select id from auth.users where email = 'you@example.com';`

The anon key is designed to be public; the security rules in `schema.sql` decide what each person can read and change. Never put the **service_role** key in Netlify or GitHub.

Supabase's built-in email sender is limited to a few sign-in emails per hour. Before launch, connect your own email provider under **Authentication → Emails → SMTP settings**.

## Run it on your computer

You need Node.js 20 or newer.

```
npm install
npm run dev
```

Then open the address it prints (usually http://localhost:5173).

## Put it online (Netlify)

1. Push this folder to a GitHub repository.
2. In Netlify: **Add new site → Import an existing project → GitHub**, and pick the repository.
3. Netlify reads `netlify.toml` and uses these settings automatically: build command `npm run build`, publish folder `dist`.
4. Deploy. Every push to GitHub updates the live site.

The `/api/avy` proxy in `netlify/functions/avy.mjs` fetches forecasts from avalanche.org on the server and caches them for a few minutes.

## Settings

Edit `src/config.js`:

- `CENTER_ID`: the avalanche.org center (COAA = Central Oregon Avalanche Center)
- `TREELINE_FT`: elevations that split above, near and below treeline. **Confirm these with the avalanche center before launch.**
- `WX_POINTS`: mountain weather locations
- `TOPO_TILES`: the base map. OpenTopoMap is free for light use. For heavier traffic, switch to a provider with a free key such as MapTiler.

## Before launch checklist

- [ ] Ask the Central Oregon Avalanche Center for permission/partnership to display their forecast, and follow avalanche.org's data terms
- [ ] Confirm treeline elevations in `src/config.js`
- [ ] Have the Terms and Privacy text on the About page reviewed by a lawyer
- [ ] Check the map tile provider's usage policy for your expected traffic
- [ ] Set up a custom email sender (SMTP) in Supabase so sign-in emails aren't rate-limited

## Tests

```
npm test
```
