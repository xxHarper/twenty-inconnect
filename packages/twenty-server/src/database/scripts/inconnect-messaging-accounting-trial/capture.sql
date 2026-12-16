\getenv trial_system_id B_TRIAL_SYSTEM_ID
\getenv trial_database B_TRIAL_DATABASE
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '4000ms';
SET LOCAL lock_timeout = '500ms';

SELECT 1 / (COALESCE(current_database() = :'trial_database'
  AND current_database() COLLATE "C" ~ '^ic_msg_b_[a-f0-9]{12}$'
  AND session_user::text = current_database()::text || '_owner'
  AND current_user = session_user
  AND inet_server_addr() = inet '127.0.0.1'
  AND inet_server_port() = 58432
  AND current_setting('data_directory') = '/trial/pgdata'
  AND system_identifier::text = :'trial_system_id', false)::integer) AS target_guard
FROM pg_control_system() \gset

WITH foreign_key_targets(relation, key_columns) AS (
  VALUES
    (to_regclass('core."inconnectMessagingProviderConnection"'), ARRAY['id', 'workspaceId']),
    (to_regclass('core."inconnectMessagingMessage"'), ARRAY['id', 'providerConnectionId', 'workspaceId'])
)
SELECT 1 / ((
  to_regclass('core."inconnectMessagingWebhookReceipt"') IS NOT NULL
  AND to_regclass('core."inconnectMessagingProviderStatusEvent"') IS NOT NULL
  AND to_regprocedure('pg_catalog.gen_random_uuid()') IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM foreign_key_targets AS target WHERE NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_index AS idx
      WHERE idx.indrelid = target.relation AND idx.indisunique AND idx.indisvalid
        AND idx.indimmediate AND idx.indpred IS NULL AND idx.indexprs IS NULL
        AND target.key_columns = (
          SELECT array_agg(attr.attname::text ORDER BY attr.attname COLLATE "C")
          FROM unnest(idx.indkey::smallint[]) WITH ORDINALITY AS indexed_column(attnum, ordinal)
          JOIN pg_catalog.pg_attribute AS attr ON attr.attrelid = idx.indrelid AND attr.attnum = indexed_column.attnum
          WHERE indexed_column.ordinal <= idx.indnkeyatts
        )
    )
  ))::integer) AS prerequisite_guard \gset

WITH provisioned AS (
  SELECT id FROM core.workspace WHERE "activationStatus" IN ('CREATED', 'ACTIVE', 'SUSPENDED')
), tracking AS (
  SELECT id, name, "workspaceId", attempt, "isInitial", status,
    to_char("createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt"
  FROM core."upgradeMigration"
  WHERE "workspaceId" IS NULL OR "workspaceId" IN (SELECT id FROM provisioned)
)
SELECT json_build_object(
  'target', json_build_object(
    'systemId', system_identifier::text, 'database', current_database(), 'role', session_user,
    'address', host(inet_server_addr()), 'port', inet_server_port(),
    'dataDirectory', current_setting('data_directory'), 'serverVersion', current_setting('server_version_num')),
  'workspaces', COALESCE((SELECT json_agg(id ORDER BY id) FROM provisioned), '[]'::json),
  'workspaceCreatedAt', COALESCE((SELECT json_object_agg(id,
    to_char("createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')) FROM core.workspace), '{}'::json),
  'legacyNames', COALESCE((SELECT json_agg(name ORDER BY name) FROM core._typeorm_migrations), '[]'::json),
  'accountingTables', json_build_array(
    to_regclass('core."inconnectMessagingCostRate"') IS NOT NULL,
    to_regclass('core."inconnectMessagingCostEstimate"') IS NOT NULL,
    to_regclass('core."inconnectMessagingFinancialEvidence"') IS NOT NULL),
  'tracking', COALESCE((SELECT json_agg(tracking ORDER BY id) FROM tracking), '[]'::json)
) FROM pg_control_system();
COMMIT;
