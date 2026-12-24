# Team task tracker API

Express and PostgreSQL, in TypeScript that Node 24 runs directly (no build step).

## Setup

```sh
npm install
cp .env.example .env     # then fill in JWT_SECRET
npm run migrate
npm start                # node src/server.ts
```

Variables already set in the environment take precedence over `.env`.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start and restart on changes |
| `npm run migrate` | Apply pending files from `migrations/`, in name order |
| `npm run set-role -- <email> <admin\|member>` | Change a user's role |
| `npm test` | Run the test suite against `DATABASE_URL` |
| `npm run typecheck` | Type-check with `tsc` (Node itself only strips types) |

The tests create temporary `test_*` schemas in the `DATABASE_URL` database and drop
them afterwards, so existing data is not touched.

## API

Everything under `/projects` needs an `Authorization: Bearer <token>` header.

| Endpoint | Body or query | Success |
| --- | --- | --- |
| `GET /health` | | 200, or 503 if the database is down |
| `POST /auth/signup` | `email`, `name`, `password` (8–128 characters) | 201 `{ user, token }` |
| `POST /auth/login` | `email`, `password` | 200 `{ user, token }` |
| `POST /projects` | `name` | 201 project |
| `DELETE /projects/:projectId` | | 204; also deletes its tasks |
| `POST /projects/:projectId/tasks` | `title`; optional `dueDate`, `status`, `priority`, `assigneeId` | 201 task |
| `GET /projects/:projectId/tasks` | `?status=&page=1&limit=20` (limit up to 100) | 200 `{ data, pagination }` |

- `status`: `todo` (default), `in_progress`, `done`
- `priority`: `low`, `medium` (default), `high`
- `dueDate`: a calendar date, `YYYY-MM-DD`

Errors look like `{ "error": { "code", "message", "details"? } }`.

### Permissions

- The team shares its projects: any signed-in user can add and list tasks in any project.
- Only a project's owner or an admin can delete it.
- Signup always creates a `member`. Use `npm run set-role` to make an admin. Role changes
  apply at once, without logging in again.

## Layout

- `src/routes`: HTTP only; validates input and calls a service
- `src/services`: business rules and permissions
- `src/repositories`: SQL; turns constraint violations into typed errors
- `src/errors.ts`: the typed errors, turned into responses by `src/middleware/error-handler.ts`
