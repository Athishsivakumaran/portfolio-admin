CREATE TABLE IF NOT EXISTS access_requests (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requested_name TEXT,
  email          TEXT NOT NULL,
  phone          TEXT,
  status         TEXT NOT NULL DEFAULT 'open'
                 CHECK (status IN ('open', 'reviewed')),
  reviewed_at    TIMESTAMPTZ,
  reviewed_by    UUID REFERENCES user_profiles(id) ON DELETE SET NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS access_requests_status_idx
  ON access_requests (status);

CREATE INDEX IF NOT EXISTS access_requests_email_lower_idx
  ON access_requests (lower(email));

CREATE INDEX IF NOT EXISTS access_requests_updated_at_idx
  ON access_requests (updated_at DESC);

DROP TRIGGER IF EXISTS access_requests_updated_at ON access_requests;
CREATE TRIGGER access_requests_updated_at
  BEFORE UPDATE ON access_requests
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
