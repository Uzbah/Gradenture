# supabase

> **Keep this file current.** If you add, remove, rename, or materially change any file in this folder, update this CLAUDE.md in the same change. A stale CLAUDE.md is worse than none.

Supabase is hosted (not a container). This folder holds only `migrations/` — the single source of truth for schema, constraints, and RLS. There is no `seed.sql` and no `config.toml` yet.

Apply by pasting each new file into the SQL editor **in filename order** (that is how the dev project has been migrated). If switching to the CLI, first mark the already-applied files with `supabase migration repair --status applied <versions...>`, otherwise `supabase db push` re-runs everything and fails. After applying, bootstrap the first super admin by hand:

```sql
UPDATE public.users SET role = 'super_admin' WHERE email = 'you@example.com';
```

Rules: one migration per schema change; never edit an applied migration — add a new one. Any new table must enable RLS. Keep `CHECK` constraints in sync with the `Literal[...]` types in `backend/src/schemas`.
