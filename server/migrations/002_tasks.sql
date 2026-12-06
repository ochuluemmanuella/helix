-- Study planner: scheduled study tasks that, once ticked off, come back for spaced revision.

CREATE TABLE tasks (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- Deleting a subject keeps the task, just un-labelled
  subject_id        uuid REFERENCES subjects(id) ON DELETE SET NULL,
  title             text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  notes             text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 4000),
  planned_date      date NOT NULL,
  start_time        time,
  duration_minutes  integer CHECK (duration_minutes BETWEEN 5 AND 720),
  completed_at      timestamptz,
  -- SM-2 state for revising the task after it has been completed (same maths as flashcards)
  ease_factor       double precision NOT NULL DEFAULT 2.5,
  interval_days     integer NOT NULL DEFAULT 0,
  repetitions       integer NOT NULL DEFAULT 0,
  lapses            integer NOT NULL DEFAULT 0,
  review_due_at     timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
-- "What's planned this week"
CREATE INDEX tasks_user_date_idx ON tasks (user_id, planned_date);
-- "What needs revising now": only completed tasks have a due date
CREATE INDEX tasks_user_revision_idx ON tasks (user_id, review_due_at) WHERE review_due_at IS NOT NULL;

CREATE TABLE task_reviews (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  task_id      uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  rating       text NOT NULL CHECK (rating IN ('again', 'hard', 'good', 'easy')),
  duration_ms  integer CHECK (duration_ms >= 0),
  reviewed_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX task_reviews_user_time_idx ON task_reviews (user_id, reviewed_at DESC);
