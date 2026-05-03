-- Replace the email below after the auth user exists in auth.users.
-- This script provisions the first master admin for the hosted project.

WITH target_user AS (
  SELECT id, email, raw_user_meta_data
  FROM auth.users
  WHERE lower(email) = lower('replace-with-your-google-email@example.com')
  LIMIT 1
),
upsert_profile AS (
  INSERT INTO public.user_profiles (
    id,
    company_id,
    full_name,
    email,
    role,
    status,
    invited_at,
    activated_at,
    updated_at
  )
  SELECT
    t.id,
    NULL,
    COALESCE(t.raw_user_meta_data ->> 'full_name', t.raw_user_meta_data ->> 'name', t.email),
    t.email,
    'admin',
    'active',
    now(),
    now(),
    now()
  FROM target_user t
  ON CONFLICT (id) DO UPDATE
  SET
    company_id = NULL,
    full_name = EXCLUDED.full_name,
    email = EXCLUDED.email,
    role = 'admin',
    status = 'active',
    activated_at = COALESCE(public.user_profiles.activated_at, now()),
    disabled_at = NULL,
    updated_at = now()
  RETURNING id
)
SELECT * FROM upsert_profile;
