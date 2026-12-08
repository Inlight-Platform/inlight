# Production affiliations migration runbook

**Status: draft for operator review; not authorization to run.** The migration is `scripts/rehearsal_school_affiliations_migration.sql`. The user reported a local commit, but no local results, applied SQL fingerprint, production schema, backup entitlement, connection, or restoration has been independently established for this runbook. The grouped-picker build and admin approval flow need their own release review. The existing admin approval path inserts a studio without the newly required `school_id` and needs remediation before that flow can continue working after this migration.

## 1. Final review and stop conditions

1. Obtain the exact SQL used in the local rehearsal and its verification output. Compare it byte-for-byte with the candidate file, or compare SHA-256 hashes. Do not infer identity merely from the filename. Check that the candidate includes `user_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE` in `profile_departments`, and that the approved 33 names and slugs are present. Record the approved file hash and keep the verified file unchanged.
2. Review the transaction from `BEGIN` through `COMMIT`, the backfill, `pd` alias for `p&d`, case-insensitive `UGFTV`/`ugftv`, the trigger, permissions, projection and view. Confirm the Strasberg badge auto-join trigger is disabled after the approved trigger-only migration; review existing memberships separately. Review database function privileges and RLS with the actual production schema, and coordinate application release order.
3. The file checks **exactly 23 rows by count plus audited ID, name, and `badge_tag`**; it aborts for mismatches in those fields, duplicate tags ignoring case, proposed-slug collisions, invalid new slugs, or an existing profile badge that does not match an audited tag or `pd`. It does **not** compare descriptions, icons, `created_at`, other schema fields, or all migration dependencies with the audit; it does not guarantee an abort on every kind of drift. Description and icon drift is acceptable because the migration does not change those fields. Review other schema and dependency differences separately before proceeding. A NULL element in a badge array is treated as unmapped. Changes made after the audit may cause an intentional abort.
4. `profiles.badges` is not rewritten by the migration. The new trigger rejects *any* unmapped badge during future badge writes, including unrelated badges. Verify this restriction and the handling of future admin-created departments are acceptable. The old profile editor may normalize `p&d` and `UGFTV`; coordinate the deployed UI with the database behavior.
5. Choose a maintenance window and arrange for a controlled pause of writes to the affected data. The migration locks `studios` and `profiles`; coordinate timeouts and any long-running transactions. Record the target project, operator, UTC times, approved SQL hash, pre-migration row counts and the chosen recovery plan. Preserve a secure copy of the pre-migration audit, including relevant badge-to-user links, without publishing member data.
6. **NEVER run `scripts/rehearsal_school_affiliations_seed.sql` in production.** It is local rehearsal data, including test accounts.

## 2. Backup and local restore rehearsal

The operator runs every command. Database reads and dumps below target production only where explicitly indicated; **the restore targets a new local scratch database only**. Never substitute production or another hosted connection for the local host and port. Do not run the production migration until the restore rehearsal succeeds and a recovery path has been reviewed.

In the Supabase Dashboard, independently review the intended production project and its **Database → Backups** recovery points and retention. Record the project reference, time zone, operator, and whether an adequately recent PITR or daily point exists. This runbook does not establish the project's entitlement. Database backups do not contain Storage objects; a restore can cause downtime and loss of writes after its recovery point. See https://supabase.com/docs/guides/platform/backups.

### 2.1 Prepare connection variables and record source counts

Copy the production host, port, user, and database name from the reviewed project's connection settings. Set these in your shell, replacing placeholders; never put a password in these commands. `-W` prompts for a password. Check that the `pg_dump` major version is at least the server major version and that your user has sufficient read privileges. Store the archive securely because it contains profile data.

```sh
export PROD_DB_HOST='<production-database-host>'
export PROD_DB_PORT='<production-database-port>'
export PROD_DB_USER='<production-database-user>'
export PROD_DB_NAME='<production-database-name>'
```

Pause writes for the period covering the source counts and dump, or use a coordinated snapshot procedure. If writes continue, the counts below may legitimately differ from the dump's snapshot. Run this production read and save its results securely:

```sh
env -u PGHOSTADDR -u PGSERVICE -u PGSERVICEFILE PGSSLMODE=require \
  psql -X -W -h "$PROD_DB_HOST" -p "$PROD_DB_PORT" -U "$PROD_DB_USER" -d "$PROD_DB_NAME" \
  -v ON_ERROR_STOP=1 -c "BEGIN READ ONLY; SELECT 'studios' AS table_name, count(*) FROM public.studios UNION ALL SELECT 'profiles', count(*) FROM public.profiles UNION ALL SELECT 'studio_posts', count(*) FROM public.studio_posts UNION ALL SELECT 'studio_comments', count(*) FROM public.studio_comments ORDER BY table_name; ROLLBACK;"
```

### 2.2 Dump full public schema and retain the two-table artifact

Run each command separately against the reviewed production host. The first archive includes the accessible objects and data selected from `public`; it does **not** include all other schemas, global roles, passwords, Storage objects, or other external dependencies. Schema-scoped `pg_dump` does not automatically include dependencies outside the selected schema. Objects introduced by this migration do not yet exist in the pre-migration archive. A working Supabase Dashboard recovery point or another separately tested whole-database recovery procedure remains necessary for an exact full-project rollback. See https://www.postgresql.org/docs/current/app-pgdump.html.

```sh
env -u PGHOSTADDR -u PGSERVICE -u PGSERVICEFILE PGSSLMODE=require \
  pg_dump -W -h "$PROD_DB_HOST" -p "$PROD_DB_PORT" -U "$PROD_DB_USER" -d "$PROD_DB_NAME" \
  --format=custom --schema=public --file=affiliations-public-pre-migration.dump
```

Keep the original requested two-table archive as a separate artifact:

```sh
env -u PGHOSTADDR -u PGSERVICE -u PGSERVICEFILE PGSSLMODE=require \
  pg_dump -W -h "$PROD_DB_HOST" -p "$PROD_DB_PORT" -U "$PROD_DB_USER" -d "$PROD_DB_NAME" \
  --format=custom -t public.studios -t public.profiles --file=affiliations-two-tables.dump
```

Inspect and decode each archive without writing to a database. Run these individually and stop on any failure. The list should include the relevant objects and data; successful decoding is not proof that restoration works.

```sh
pg_restore --list affiliations-public-pre-migration.dump
```

```sh
pg_restore --exit-on-error --file=/dev/null affiliations-public-pre-migration.dump
```

```sh
pg_restore --list affiliations-two-tables.dump
```

```sh
pg_restore --exit-on-error --file=/dev/null affiliations-two-tables.dump
```

### 2.3 Create a scratch database and restore locally only

Use the local PostgreSQL server at `127.0.0.1:54322` and local `postgres` account. Confirm the server is the intended local stack and has sufficient disk space. The following creates a new database named `affiliations_restore_rehearsal`; it fails if that name already exists. Do not replace or drop an existing database. The PostgreSQL client utilities and local server must be version-compatible. All these commands use explicit local host and port and do not use the production connection variables.

```sh
env -u PGHOSTADDR -u PGSERVICE -u PGSERVICEFILE createdb -W -h 127.0.0.1 -p 54322 -U postgres --template=template0 affiliations_restore_rehearsal
```

Restore only to that newly created scratch database. `--clean --if-exists` can drop objects in its **target**, so check the literal host, port, and database name carefully before running. `--single-transaction` rolls back the restore on an error; `--no-owner --no-acl` means this exercise does not validate owners or grants.

```sh
env -u PGHOSTADDR -u PGSERVICE -u PGSERVICEFILE pg_restore -W -h 127.0.0.1 -p 54322 -U postgres -d affiliations_restore_rehearsal --clean --if-exists --no-owner --no-acl --exit-on-error --single-transaction affiliations-public-pre-migration.dump
```

A plain scratch database can lack `auth`, `storage`, `private`, Supabase roles, extensions, functions, or other dependencies referenced by `public`. If restoration reports a missing dependency, incompatible extension, permission error, or any other error, stop: do not claim success or bypass the error. A compatible isolated Supabase restore target with the required pre-existing schemas, extensions and roles, or an independently tested dashboard recovery point, is needed. Do not point this command at an existing local app database or a hosted project. `--no-owner --no-acl` also means successful row counts do not prove production ownership, RLS or grants are recoverable.

### 2.4 Compare restored local counts

Run the following against the scratch database only and compare each number with the recorded, write-quiesced production counts from 2.1:

```sh
env -u PGHOSTADDR -u PGSERVICE -u PGSERVICEFILE psql -X -W -h 127.0.0.1 -p 54322 -U postgres -d affiliations_restore_rehearsal -v ON_ERROR_STOP=1 -c "BEGIN READ ONLY; SELECT 'studios' AS table_name, count(*) FROM public.studios UNION ALL SELECT 'profiles', count(*) FROM public.profiles UNION ALL SELECT 'studio_posts', count(*) FROM public.studio_posts UNION ALL SELECT 'studio_comments', count(*) FROM public.studio_comments ORDER BY table_name; ROLLBACK;"
```

Review the restored 23 studio IDs and tags against the audited values, as well as relevant triggers, function definitions, and representative relationships. Counts are a smoke check, not proof of complete recovery. Review permissions separately; they were deliberately excluded from this rehearsal's restore. Stop if any required check fails.

### 2.5 Cleanup only after production verifies

Keep both archives and the scratch database through the migration and verification, and follow the operator's retention policy. **Only after production verifies, retention requirements are met, and the operator explicitly decides to clean up**, check the literal local target and run:

```sh
env -u PGHOSTADDR -u PGSERVICE -u PGSERVICEFILE dropdb -W -h 127.0.0.1 -p 54322 -U postgres affiliations_restore_rehearsal
```

This permanently deletes that local database. To delete the archives from the current directory after the same decision, first inspect their paths, then run:

```sh
ls -l affiliations-public-pre-migration.dump affiliations-two-tables.dump
```

```sh
rm -i affiliations-public-pre-migration.dump affiliations-two-tables.dump
```

Do not delete the only viable recovery copy; `rm -i` prompts for each file. Cleanup does not affect a separate Dashboard backup.

## 3. Apply in the SQL Editor

1. In the Supabase Dashboard, select the intended production project and independently check the project reference shown in the Dashboard. Open **SQL Editor** and a new query. Ensure no SQL selection or other statements are present.
2. Paste the complete contents of the hash-reviewed migration file, from `BEGIN;` through `COMMIT;`, into a single query. Do not paste or run the seed. Review the target again, then run the complete script once during the approved window.
3. The logical sequence is: `BEGIN`; lock two tables; create two temporary tables and insert 23 and 33 rows; run the precondition `DO`; create and seed three schools; alter and backfill studios; insert 33 departments; create indexes, alias and membership tables; backfill membership; create the sync trigger; extend the projection and view; run the membership comparison `DO`; `NOTIFY`; `COMMIT`. PostgreSQL command tags would correspond to those operations, but the SQL Editor may display only a final success/no-results message or an error rather than a line-by-line log. Do not expect or invent a particular sequence of displayed output.
4. If the editor reports an error, a timeout, lost connection, or ambiguous outcome, stop. Do not run only the remainder or immediately rerun the script. Determine whether `COMMIT` occurred using schema and data inspection in a fresh session. An error before commit normally aborts the transaction, but an ambiguous connection outcome requires inspection. Capture the error and use the rollback decision below.

## 4. Verification

Run checks against the correct production project as an authorized operator. Avoid exposing real member information in shared channels.

### 4.1 Original studios

Expected: 23 rows and every `matches` value true. This checks ID, name, badge tag, and NYU parent. Description and icon drift is acceptable; the migration does not change those fields.

```sql
SELECT e.id, e.name AS expected_name, s.name AS actual_name,
       e.badge_tag AS expected_tag, s.badge_tag AS actual_tag,
       sch.name AS school,
       COALESCE(s.name = e.name AND s.badge_tag = e.badge_tag
                AND sch.school_key = 'nyu', false) AS matches
FROM (VALUES
  ('f0bcd69f-f9d1-46b2-8a5f-55674176694a', 'Atlantic Theater Company', 'atlantic'),
  ('88e7452f-8cf6-4df4-a539-413417c60cfe', 'CCM', 'ccm'),
  ('dfe8c8e6-0bcd-4edb-9985-b5595181afb1', 'Cinema Studies', 'cinemastudies'),
  ('23fc6e72-ca5e-41f7-8e0b-4ed983818187', 'Classical Studio', 'classical'),
  ('7aa61903-e138-4f28-8703-afb38cbef8d9', 'Clive Davis Institute', 'recordedmusic'),
  ('794fee53-f865-4a56-8b9c-79a354fdcd62', 'Collaborative Arts', 'collabarts'),
  ('982a926c-eac0-4ba7-b92a-8892d9eee29e', 'Dance', 'dance'),
  ('de62781a-99e9-4316-8c2f-076163dbaac8', 'Experimental Theatre Wing', 'etw'),
  ('09509e08-dc6f-4f54-8a1e-6be75df069c1', 'Film and TV', 'UGFTV'),
  ('a0a65518-1418-41a0-942c-101ffa53aeab', 'Game Design', 'gamedesign'),
  ('a5bc3523-002f-4def-86cc-36a0cc994714', 'Graduate Acting', 'gradacting'),
  ('b243007d-dfcd-45bc-b6a5-b9afffe3f62b', 'Interactive Media Arts', 'ima'),
  ('9c420708-fed6-4458-b5a2-3bbd7aad26ca', 'Meisner', 'meisner'),
  ('99db21ba-91c1-4e90-b5f4-0e4f5d8c22b0', 'Music', 'music'),
  ('27bc91b9-27c5-4b52-b008-915701f6aeba', 'New Studio on Broadway', 'nsb'),
  ('c3180563-4e4b-4ba9-9d42-d14e40188a50', 'NYU Tandon IDM', 'nyutandonidm'),
  ('1bac2076-889c-4d55-a28c-9a2ef0e30ce0', 'Photography', 'photography'),
  ('e1331956-576c-4ab3-9fbf-6c52be40c73a', 'Playwrights Horizons', 'playwrights'),
  ('b73c8f70-64ff-40e1-b416-1c8fc84640f7', 'Production and Design', 'p&d'),
  ('1db5e5cf-e3b6-4005-a44f-05c5a675c52f', 'Stella Adler', 'adler'),
  ('22675413-4fd9-40cc-a20d-7b7932547944', 'Stonestreet Studios', 'stonestreet'),
  ('34e03be2-702e-45db-9f86-1a7f2fd5f867', 'Strasberg', 'strasberg'),
  ('adc4a8ac-5539-4835-83d1-6d929fe476cb', 'The Innovation Studio', 'innovation')
) AS e(id, name, badge_tag)
LEFT JOIN public.studios s ON s.id = e.id::uuid
LEFT JOIN public.schools sch ON sch.id = s.school_id
ORDER BY e.name;
```

### 4.2 Counts

Expected: NYU 23, Pratt Institute 15, The New School 18. Compare the 33 new names and slugs with the approved migration list as well; counts alone do not prove the entries are correct.

```sql
SELECT sch.name, count(s.id) AS departments
FROM public.schools sch
LEFT JOIN public.studios s ON s.school_id = sch.id
GROUP BY sch.id, sch.name
ORDER BY sch.name;
```

### 4.3 Member links

Use the following aggregate reconciliation for all profiles. Expected: zero missing and zero extra links. It uses the migration's alias table, so also compare selected `pd`, `p&d`, `ugftv`, `UGFTV`, and normal cases against the independent pre-migration audit, where those values exist. Do not assume every variant has a production member. Inspect authorized real member records privately; do not paste member details into the runbook.

```sql
WITH expected AS (
  SELECT DISTINCT p.user_id, a.studio_id
  FROM public.profiles p
  CROSS JOIN LATERAL unnest(p.badges) AS b(badge)
  JOIN public.department_badge_aliases a ON a.badge_key = lower(b.badge)
), missing AS (
  SELECT user_id, studio_id FROM expected
  EXCEPT SELECT user_id, studio_id FROM public.profile_departments
), extra AS (
  SELECT user_id, studio_id FROM public.profile_departments
  EXCEPT SELECT user_id, studio_id FROM expected
)
SELECT (SELECT count(*) FROM missing) AS missing_links,
       (SELECT count(*) FROM extra) AS extra_links;
```

### 4.4 Rejection, rolled back

Use **only an explicitly designated test profile** and replace the placeholder UUID before running. This deliberately attempts a write even though the transaction is rolled back. Schedule it within the approved window and assess other profile triggers first. The SQL raises a notice only on the expected rejection; any other error or an unexpectedly accepted update is a failure.

```sql
BEGIN;
DO $$
DECLARE affected integer;
BEGIN
  BEGIN
    UPDATE public.profiles
    SET badges = ARRAY['rehearsal-unmapped-badge']
    WHERE user_id = '<DESIGNATED_TEST_USER_UUID>'::uuid;
    GET DIAGNOSTICS affected = ROW_COUNT;
    IF affected <> 1 THEN
      RAISE EXCEPTION 'Expected one designated test profile; found %', affected;
    END IF;
    RAISE EXCEPTION 'Unmapped badge was unexpectedly accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'Unmapped profile badge' THEN
      RAISE NOTICE 'Expected rejection: %', SQLERRM;
    ELSE
      RAISE;
    END IF;
  END;
END;
$$;
ROLLBACK;
```

Afterward inspect the designated profile's badges and links against their pre-test values. Review the existing Strasberg trigger and membership, and exercise profile picker selection/removal with a designated account. Reopen writes only after the operator has reviewed the results.

## 5. Abort or rollback

1. **Error before commit:** keep writes paused, record the error, and inspect from a fresh session whether the transaction committed. If no schema or data changes committed, PostgreSQL has rolled back the transaction; resolve the precondition or schema discrepancy and repeat the full review before retrying. If commit status is uncertain, do not assume rollback.
2. **Committed but verification fails:** stop further migration and pause affected writes. Restore the previous application version first if appropriate; preserve the current database state and logs for analysis. The migration leaves legacy badge arrays and old studio IDs in place, but it also introduces new tables, a profile trigger, and a non-null `school_id`. Reverting application code alone does not undo those database changes, and the old admin approval flow can fail. Do not run destructive ad hoc SQL or assume that removing objects is safe.
3. **Dashboard backup/PITR restore, if available and chosen:** identify the exact recorded pre-migration restore point in **Database → Backups** or the PITR settings; review the Dashboard's selected project and timestamp, expected downtime, replication requirements and the data written since that point. If supported, restore to a new project first for inspection. After explicit operator approval of the data-loss window, use the Dashboard restore workflow and its confirmation to restore the selected point. After it finishes, inspect schema, triggers, access, original studios, badges and memberships; reconcile data created after the recovery point before reopening. Supabase's procedure and limitations: https://supabase.com/docs/guides/platform/backups
4. **Logical archive fallback:** the public-schema and two-table archives do not contain every database dependency. A generic in-place restore command is not safe to prescribe for a live Supabase database with existing objects, managed schemas, roles, foreign keys and post-backup writes. Use the isolated-target rehearsal from step 2 where its dependencies permit, inspect the recovered objects and data, and prepare a separate, reviewed reconciliation or restore plan for the actual target. Do not run `pg_restore --clean` or overwrite production tables from this archive without that plan and explicit approval. PostgreSQL notes the limitations of selected-object restoration: https://www.postgresql.org/docs/current/app-pgrestore.html
5. Record the outcome, preserve backups and logs, and resume writes only after the operator has reviewed recovery and any post-backup data reconciliation.
