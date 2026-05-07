CREATE TABLE IF NOT EXISTS app_audit_events (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  occurred_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor_user_id  UUID REFERENCES user_profiles(id) ON DELETE SET NULL,
  company_id     UUID REFERENCES companies(id) ON DELETE SET NULL,
  action         TEXT NOT NULL,
  entity_type    TEXT NOT NULL,
  entity_id      TEXT NOT NULL,
  request_id     TEXT,
  metadata       JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS app_audit_events_company_time_idx
  ON app_audit_events (company_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS app_audit_events_actor_time_idx
  ON app_audit_events (actor_user_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS app_audit_events_action_idx
  ON app_audit_events (action);
