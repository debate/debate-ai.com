-- Per-user Tabroom email + encrypted password/session for ballot control
-- (Settings → Debate Account). Mirrors service_logins crypto; ensured at
-- runtime by lib/user-tabroom-login/store.ts as well.
CREATE TABLE IF NOT EXISTS "user_tabroom_logins" (
  "user_id" text PRIMARY KEY NOT NULL,
  "email" text,
  "password_enc" text,
  "token_enc" text,
  "token_expires_at" integer,
  "last_login_at" integer,
  "last_failure_at" integer,
  "failure_count" integer DEFAULT 0 NOT NULL,
  "last_error" text,
  "updated_at" integer NOT NULL
);
