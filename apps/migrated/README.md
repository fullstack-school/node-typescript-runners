# Team task tracker API

TypeScript, Express 5 and PostgreSQL (13+). Needs Node 22+.

## Setup

```sh
npm install
cp .env.example .env     # then set DATABASE_URL and JWT_SECRET
npm run migrate          # apply migrations/*.sql
npm run dev              # node --watch src/server.ts; npm start runs it without the watcher
```

There is no build step: Node runs the TypeScript files.

Everyone signs up as a `member`. To make someone an admin:

```sh
npm run set-role -- ada@example.com admin
```

## Tests

`npm test` uses the `DATABASE_URL` database (from the environment or `.env`). Each test file
creates a temporary `test_*` schema and drops it afterwards, so existing tables are not touched.
The database user needs permission to create schemas.

## Endpoints

`/projects` routes need `Authorization: Bearer <token>`.

| Method and path | Body or query | Success |
| --- | --- | --- |
| `GET /health` | | 200, or 503 if the database is down |
| `POST /auth/signup` | `email`, `name`, `password` (8-128 characters) | 201 `{ user, token }` |
| `POST /auth/login` | `email`, `password` | 200 `{ user, token }` |
| `POST /projects` | `name` | 201 project |
| `DELETE /projects/:projectId` | | 204; admin or owner only, also deletes its tasks |
| `POST /projects/:projectId/tasks` | `title`, optional `dueDate` (`YYYY-MM-DD`), `status`, `priority`, `assigneeId` | 201 task |
| `GET /projects/:projectId/tasks` | `status`, `page` (default 1), `limit` (default 20, max 100) | 200 `{ data, pagination }`, newest first |

- `status`: `todo` (default), `in_progress`, `done`
- `priority`: `low`, `medium` (default), `high`
- Any logged-in user can add and list tasks in any project.

Errors look like `{ "error": { "code", "message", "details"? } }`. Codes: `VALIDATION_ERROR` (400),
`BAD_REQUEST` (malformed or oversized body), `UNAUTHORIZED` (401), `FORBIDDEN` (403),
`NOT_FOUND` (404), `CONFLICT` (409), `INTERNAL_ERROR` (500).

## Layout

- `src/routes`: HTTP and input validation
- `src/services`: business rules and authorization
- `src/repositories`: SQL
- `src/errors`: typed errors, turned into responses by `src/middleware/errorHandler.ts`
- `migrations`: SQL files run in name order; add a new file instead of editing an applied one
