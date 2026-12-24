# Task tracker API

REST API for a team task tracker: Express 5, PostgreSQL, and TypeScript run directly by Node 24 (no build step).

## Setup

```sh
npm install
cp .env.example .env   # then set JWT_SECRET
npm run migrate
npm start              # node src/server.ts
```

| Command | Purpose |
| --- | --- |
| `npm test` | Run the test suite against `DATABASE_URL` |
| `npm run typecheck` | Type-check (Node strips types without checking them) |
| `npm run migrate` | Apply pending files from `migrations/` |
| `npm run set-role -- <email> <admin\|member>` | Change a user's role |

Variables set in the environment take precedence over `.env`.

Sign-up always creates a `member`. Use `set-role` to make the first admin; it takes effect immediately, even for tokens already issued.

## Endpoints

Everything under `/projects` needs an `Authorization: Bearer <token>` header.

| Method and path | Body or query | Success |
| --- | --- | --- |
| `GET /health` | | 200, or 503 if the database is down |
| `POST /auth/signup` | `email`, `password` (8–128 characters) | 201 `{ user, token }` |
| `POST /auth/login` | `email`, `password` | 200 `{ user, token }` |
| `POST /projects` | `name` | 201 project |
| `DELETE /projects/:projectId` | | 204; owner or admin only; deletes its tasks too |
| `POST /projects/:projectId/tasks` | `title`, optional `dueDate` (`YYYY-MM-DD`), `status`, `priority`, `assigneeId` | 201 task |
| `GET /projects/:projectId/tasks` | `?status=&page=1&limit=20` (limit up to 100) | 200 `{ data, pagination }` |

- `status`: `todo` (default), `in_progress`, `done`
- `priority`: `low`, `medium` (default), `high`

Projects are shared by the whole team: any signed-in user can add and list tasks in any project.

Errors look like `{ "error": { "code", "message", "details"? } }`. Codes: `VALIDATION_ERROR` and `BAD_REQUEST` (400), `UNAUTHORIZED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `CONFLICT` (409), `PAYLOAD_TOO_LARGE` (413), `INTERNAL_ERROR` (500). Unknown body fields and query parameters are rejected.

## Structure

- `src/routes`: HTTP and input validation
- `src/services`: business rules and authorization
- `src/repositories`: SQL
- `src/errors.ts`: typed errors, turned into responses by `src/middleware/error-handler.ts`
- `migrations`: SQL files, applied in filename order. Each run is a single transaction, so statements such as `CREATE INDEX CONCURRENTLY` won't work.

## Tests

Each test file creates its own temporary schema in the `DATABASE_URL` database and drops it afterwards, so existing data is left alone. The database user needs permission to create schemas.
