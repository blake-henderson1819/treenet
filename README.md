# treenet.club

A logbook for the top of a giant sequoia. Static site (GitHub Pages) + Supabase (Postgres + Storage) for persistence.

## Go live (one time)
1. Create a free project at supabase.com.
2. SQL Editor → paste `supabase/schema.sql` → Run.
3. Project Settings → API: copy the **Project URL** and the **anon public** key.
4. Edit `js/config.js`: set `provider: "supabase"`, `supabaseUrl`, `supabaseAnonKey`. Commit + push to `main`.

The anon key is public by design. Row-level security allows only: read entries, insert entries, upload webp/jpeg ≤ 2 MB.

## Moderation
Supabase dashboard → Table Editor → `entries` → delete the row. To remove its photo too: Storage → `photos` → delete the file named in `photo_path`.

## Spam protection
Client: hidden honeypot field, 40/500 char limits, photos shrunk to ≤1600px WebP/JPEG.
Server: the same length limits as CHECK constraints, filename pattern check, 2 MB / mime limit on the bucket, and a 30-entries-per-minute trigger.

## Dev
`python3 -m http.server` then open `/?store=local` to test posting with entries kept only in your own browser (never shared).
Another backend? Add a provider in `js/data.js` (list/create).

## DNS (Namecheap → Advanced DNS)
A `@` 185.199.108.153 · 185.199.109.153 · 185.199.110.153 · 185.199.111.153
CNAME `www` → `blake-henderson1819.github.io.`
Then GitHub repo Settings → Pages → Enforce HTTPS once the certificate is issued.
