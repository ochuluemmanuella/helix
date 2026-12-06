# Helix

**A study planner with built-in spaced revision, for people who study while working full-time.**

If you work 9–5 and study on the side, revision is the first thing to slip, and what you don't revise you forget. Helix lets you **plan your study week, tick sessions off as you finish them, and then brings each finished session back for revision** at growing intervals (the SM-2 algorithm), just before you'd forget it.

🔗 **Live demo:** _add your Vercel URL here_ · **API:** _add your Render URL here_

<!-- Add screenshots: docs/dashboard.png, docs/review.png -->

## Features

- **Study planner.** Add study sessions with a date, optional start time, duration, subject and notes. See your week as a daily list, tick sessions off, and edit or delete them. Repeat a session weekly for up to 26 weeks to build a timetable in one go.
- **Overdue handling.** Unfinished sessions from past days collect in an Overdue list, with one click to move them to today.
- **Spaced revision of finished tasks.** Ticking a task off schedules its first revision for the next day. After that you rate how well you remember it (*Forgot it / Hazy / Remember / Solid*) and the gap grows: 1 → 6 → longer days.
- **Flashcards (SM-2).** Keep question/answer cards per subject. Rate each card *Again / Hard / Good / Easy*, and the next review date adapts to how well you know it.
- **Daily time budget.** Set "I have 20 minutes a day". Helix measures your own average time per card and limits the queue to fit. If you have spare time, there's a "keep going" button.
- **Subjects and cards.** Organise cards by subject, edit them, reset their progress, and review one subject or all of them.
- **Progress.** Tasks done today, overdue count, revisions due, a day streak and a 7-day activity chart (tasks ticked, revisions and flashcard reviews), all computed in *your* timezone.
- **Full auth.**
  - Register / log in with bcrypt-hashed passwords and JWTs.
  - **Forgotten password.** You get a single-use, 60-minute reset link by email. Only a SHA-256 hash of the token is stored. The endpoint never reveals whether an email is registered. Using the link logs out every existing session.
  - Change password while logged in, which logs out your other devices.
  - Rate limiting on auth endpoints.
- **Keyboard-friendly review.** `Space` reveals the answer and `1`–`4` rate the card.
- Responsive, with dark mode.

## Tech stack

| Layer | Tech |
| --- | --- |
| Frontend | React 18, TypeScript, Vite, React Router. Deployed on **Vercel** |
| Backend | Node.js, Express, TypeScript, Zod validation. Deployed on **Render** |
| Database | PostgreSQL (plain SQL via `pg`, with versioned migrations) |
| Auth | bcrypt, JWT with a per-user `token_version` for revocation |
| Email | Nodemailer (any SMTP provider: Resend, Brevo, Mailtrap, Gmail…) |
| Testing / CI | Vitest, GitHub Actions (typecheck, tests, migrations against a real Postgres, client build) |

## How the scheduling works

Finished planner tasks and flashcards share the same scheduler. For a task, ticking it off counts as the first successful repetition, so its first revision is 1 day later.

Each card stores an **ease factor** (starts at 2.5), an **interval** in days, and a count of successful **repetitions**.

| Rating | What happens |
| --- | --- |
| Again | Repetitions reset; the card returns in 10 minutes; ease −0.32 |
| Hard | Interval grows (1 → 6 → interval × ease); ease −0.14 |
| Good | Interval grows (1 → 6 → interval × ease); ease unchanged |
| Easy | Interval grows ×1.3 extra; ease +0.10 |

Ease never drops below 1.3. The scheduler is a pure function in [`server/src/lib/sm2.ts`](server/src/lib/sm2.ts) with unit tests.

**Time budget:** `cards today = floor(daily minutes × 60 / your average seconds per card) − cards already reviewed today`. The average comes from your last 200 reviews, ignoring outliers. It starts at 30 s per card.

## Database schema

```
users ─┬─< subjects ─┬─< cards ─< reviews
       │             └─< tasks ─< task_reviews
       └─< password_reset_tokens
```

- `cards` holds the SM-2 state and is indexed on `(user_id, due_at)` for the "due now" query.
- `tasks` holds planned study sessions plus their revision state (SM-2 values and `review_due_at`, indexed for the "due now" query). Deleting a subject keeps its tasks.
- `reviews` and `task_reviews` keep the full history, which powers stats, streaks and time-per-card estimates.
- `password_reset_tokens` stores hashed tokens with expiry and `used_at`.

See [`server/migrations/001_init.sql`](server/migrations/001_init.sql).

## Running locally

**Prerequisites:** Node 20+ and PostgreSQL 13+ (or Docker).

```bash
# 1. Database
docker compose up -d            # or use your own Postgres

# 2. API
cd server
cp .env.example .env            # then set JWT_SECRET
npm install
npm run migrate
npm run dev                     # http://localhost:4000

# 3. Web app (new terminal)
cd client
cp .env.example .env
npm install
npm run dev                     # http://localhost:5173
```

> **Testing forgot-password locally:** leave `SMTP_HOST` empty and the reset link is printed in the API terminal. Copy it into your browser.

Run the tests with `cd server && npm test`.

## Deployment

### Database on Neon
1. Create a free project at [neon.tech](https://neon.tech) and copy its connection string.

### API on Render
1. Push this repo to GitHub.
2. In Render, go to **New → Blueprint**, select the repo, and it reads [`render.yaml`](render.yaml). When prompted, paste the Neon connection string as `DATABASE_URL`. `JWT_SECRET` is generated for you.
3. After the frontend is deployed, set `CLIENT_URL` and `CORS_ORIGINS` to your Vercel URL. Add SMTP settings so reset emails are actually sent.
4. Migrations run automatically on every start.

### Frontend on Vercel
1. **Add New → Project**, pick the repo, and set **Root Directory** to `client`.
2. Add the env var `VITE_API_URL=https://<your-render-service>.onrender.com`.
3. Deploy. `vercel.json` handles client-side routing, so links like `/reset-password?token=…` work.

> Render's free tier sleeps after inactivity, so the first request can take around 30 s.

## API reference

All routes are under `/api`. Authenticated routes need `Authorization: Bearer <token>`.

| Method | Route | Description |
| --- | --- | --- |
| POST | `/auth/register` | Create an account (seeds a starter deck) |
| POST | `/auth/login` | Log in, returns `{ token, user }` |
| GET | `/auth/me` | Current user |
| POST | `/auth/forgot-password` | Email a reset link (always returns 200) |
| POST | `/auth/reset-password/verify` | Check whether a reset token is still valid |
| POST | `/auth/reset-password` | Set a new password with a reset token |
| POST | `/auth/change-password` | Change password while logged in |
| GET | `/tasks?from=&to=` | Tasks planned between two dates (max 62 days) |
| GET | `/tasks/overdue` | Unfinished tasks from past days |
| POST | `/tasks` | Add a task (optionally `repeatWeeks` for a weekly schedule) |
| PATCH / DELETE | `/tasks/:id` | Edit / delete a task |
| POST | `/tasks/:id/complete` · `/uncomplete` | Tick a task off (starts its revision cycle) / undo |
| GET | `/tasks/revision/queue` | Completed tasks due for revision |
| POST | `/tasks/revision/:id` | Submit `{ rating, durationMs }` for a revision |
| GET / POST | `/subjects` | List (with card/due counts) / create subjects |
| GET / PATCH / DELETE | `/subjects/:id` | Read / rename / delete a subject |
| GET / POST | `/subjects/:id/cards` | List / add cards |
| PATCH / DELETE | `/cards/:id` | Edit / delete a card |
| POST | `/cards/:id/reset` | Reset a card's learning progress |
| GET | `/review/queue?subjectId=&ignoreBudget=` | Due cards that fit today's budget |
| POST | `/review/:cardId` | Submit `{ rating, durationMs }` |
| GET | `/stats` | Streak, counts, 7-day history, budget |
| PATCH | `/settings` | Daily minutes, timezone, display name |

## Roadmap

- Email reminders for today's tasks and due revisions
- Month calendar view
- Import cards from CSV / Anki
- Per-subject statistics and retention rate
- AI-generated cards from pasted notes

## License

MIT
