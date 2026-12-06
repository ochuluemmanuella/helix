-- Helix initial schema
-- gen_random_uuid() is built into PostgreSQL 13+

CREATE TABLE users (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email          text NOT NULL,
  password_hash  text NOT NULL,
  display_name   text,
  daily_minutes  integer NOT NULL DEFAULT 30 CHECK (daily_minutes BETWEEN 5 AND 600),
  timezone       text NOT NULL DEFAULT 'UTC',
  -- Bumped on password reset/change to invalidate every JWT issued before it
  token_version  integer NOT NULL DEFAULT 0,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_unique ON users (lower(email));

CREATE TABLE subjects (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  color       text NOT NULL DEFAULT '#6366f1',
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);

CREATE TABLE cards (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id     uuid NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  front          text NOT NULL CHECK (char_length(front) BETWEEN 1 AND 2000),
  back           text NOT NULL CHECK (char_length(back) BETWEEN 1 AND 4000),
  -- SM-2 scheduling state
  ease_factor    double precision NOT NULL DEFAULT 2.5,
  interval_days  integer NOT NULL DEFAULT 0,
  repetitions    integer NOT NULL DEFAULT 0,
  lapses         integer NOT NULL DEFAULT 0,
  due_at         timestamptz NOT NULL DEFAULT now(),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
-- Powers the "what's due now" query
CREATE INDEX cards_user_due_idx ON cards (user_id, due_at);
CREATE INDEX cards_subject_idx ON cards (subject_id);

-- One row per review: history for stats, streaks and time-per-card estimates
CREATE TABLE reviews (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  card_id        uuid NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  rating         text NOT NULL CHECK (rating IN ('again', 'hard', 'good', 'easy')),
  duration_ms    integer CHECK (duration_ms >= 0),
  prev_interval  integer NOT NULL,
  new_interval   integer NOT NULL,
  ease_after     double precision NOT NULL,
  reviewed_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reviews_user_time_idx ON reviews (user_id, reviewed_at DESC);

-- Forgotten-password flow. Only a SHA-256 hash of the token is stored,
-- so a database leak can't be used to reset anyone's password.
CREATE TABLE password_reset_tokens (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  text NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX password_reset_tokens_user_idx ON password_reset_tokens (user_id);
