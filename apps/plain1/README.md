# Team task tracker API

Express 5 and PostgreSQL (13+), in TypeScript run directly by Node 24. There is no build step.

## Setup

```sh
npm install
cp .env.example .env    # set DATABASE_URL, and a JWT_SECRET of 32+ characters
npm run migrate
npm start               # or: node src/server.ts
```

Variables already set in the environment take precedence over `.env`.

Everyone signs up as a `member`. To make someone an admin:

```sh
npm run set-role -- ada@example.com admin
```

## Endpoints

Everything except `/health` and `/auth/*` needs `Authorization: Bearer <token>`.

| Method and path | Body or query | Notes |
| --- | --- | --- |
| `GET /health` | | 200, or 503 if the database is unreachable |
| `POST /auth/signup` | `email`, `password` (8–128 characters) | Returns `user` and `token` |
| `POST /auth/login` | `email`, `password` | Returns `user` and `token` |
| `POST /projects` | `name` | The caller becomes the owner |
| `GET /projects` | `?page&limit` | |
| `GET /projects/:projectId` | | |
| `DELETE /projects/:projectId` | | Owner or admin only; deletes its tasks too |
| `POST /projects/:projectId/tasks` | `title`, optional `dueDate`, `status`, `priority`, `assigneeId` | |
| `GET /projects/:projectId/tasks` | `?status&page&limit` | |
| `PATCH /projects/:projectId/tasks/:taskId` | Any task fields | `null` clears `dueDate` or `assigneeId` |

- `status`: `todo` (default), `in_progress`, `done`
- `priority`: `low`, `medium` (default), `high`
- `dueDate`: `YYYY-MM-DD`
- `page` starts at 1; `limit` is 1–100, default 20

The API serves one team: any logged-in user can see every project and add or edit its tasks.

Lists return `{ "data": [...], "pagination": { "page", "limit", "total", "totalPages" } }`.
Errors return `{ "error": { "code", "message", "details"? } }`.

## Layout

- `src/routes`: HTTP input and output, validated with zod
- `src/services`: business rules and permissions; throw the typed errors in `src/errors.ts`
- `src/repositories`: SQL
- `src/http`: authentication, validation and error-handling helpers
- `migrations`: SQL files, applied in name order, each in a transaction. Add new files; don't edit applied ones.

## Tests

`npm test` uses the Postgres database in `DATABASE_URL`. Each test file works in its own temporary schema and
drops it afterwards, so existing tables are untouched. The database user needs permission to create schemas.
`npm run typecheck` checks types.
