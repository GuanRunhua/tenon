-- Run as the database owner on tenon_demo after every migration:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/demo-grants.sql
-- Safe to repeat. The runtime role was created once by hand; its privileges follow
-- docs/api/runtime.md#demo-database-privileges. A new table the API reads needs a line here.
BEGIN;

GRANT CONNECT ON DATABASE tenon_demo TO tenon_demo_runtime;
GRANT USAGE ON SCHEMA public TO tenon_demo_runtime;
GRANT SELECT ON
  public.users, public.accounts, public.sessions, public.rate_limits, public.user_preferences,
  public.two_factors, public.roles, public.role_permissions, public.user_roles, public.audit_logs,
  public.email_template_versions, public.email_messages, public.email_events
  TO tenon_demo_runtime;
GRANT INSERT, UPDATE, DELETE ON public.sessions, public.rate_limits TO tenon_demo_runtime;

-- A migration or a manual grant must never widen what visitors can change.
DO $$
DECLARE
  writable text;
BEGIN
  SELECT string_agg(format('%I.%I', schemaname, tablename), ', ' ORDER BY schemaname, tablename)
    INTO writable
    FROM pg_tables
   WHERE schemaname NOT IN ('pg_catalog', 'information_schema')
     AND format('%I.%I', schemaname, tablename) NOT IN ('public.sessions', 'public.rate_limits')
     AND has_table_privilege('tenon_demo_runtime', format('%I.%I', schemaname, tablename),
                             'INSERT, UPDATE, DELETE, TRUNCATE');
  IF writable IS NOT NULL THEN
    RAISE EXCEPTION 'tenon_demo_runtime can write to %', writable;
  END IF;
  IF has_database_privilege('tenon_demo_runtime', current_database(), 'CREATE')
     OR has_schema_privilege('tenon_demo_runtime', 'public', 'CREATE')
     OR pg_has_role('tenon_demo_runtime', current_user, 'MEMBER') THEN
    RAISE EXCEPTION 'tenon_demo_runtime can create objects or act as %', current_user;
  END IF;
END $$;

COMMIT;
SELECT 'runtime role grants applied' AS result;
