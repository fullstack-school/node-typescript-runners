# Team task tracker API

TypeScript, Express 5 and PostgreSQL (13 or later). Needs Node.js 22 or later.

## Setup

```sh
npm install
cp .env.example .env    # then set JWT_SECRET
npm run migrate
npm run dev             # or: npm run build && npm start
```

Variables set in the environment override `.env`.

Everyone signs up as a `member`. To make someone an admin:

```sh
npm run set-role -- ann@example.com admin
```

## Endpoints

| Method and path | Body or query | Success |
| --- | --- | --- |
| `GET /health` | | 200, or 503 if the database is down |
| `POST /auth/signup` | `email`, `name`, `password` (8 characters to 72 bytes) | 201 `{ user, token }` |
| `POST /auth/login` | `email`, `password` | 200 `{ user, token }` |
| `POST /projects` | `name`, `description?` | 201 project |
| `DELETE /projects/:projectId` | | 204; owner or admin only |
| `POST /projects/:projectId/tasks` | `title`, `dueDate?` (YYYY-MM-DD), `status?`, `priority?`, `assigneeId?` | 201 task |
| `GET /projects/:projectId/tasks` | `status?`, `page?` (1), `limit?` (20, max 100) | 200 `{ data, pagination }` |

- `/projects` routes need `Authorization: Bearer <token>`.
- Any logged-in user can add and list tasks in any project.
- `status` is `todo` (default), `in_progress` or `done`. `priority` is `low`, `medium` (default) or `high`.
- Deleting a project deletes its tasks.
- Errors look like `{ "error": { "code", "message", "details"? } }`.

## Layout

- `src/routes`: HTTP and input validation
- `src/services`: business rules and permissions
- `src/repositories`: SQL
- `src/errors.ts`: typed errors, turned into responses by `src/middleware/error-handler.ts`
- `migrations`: SQL files, applied once each in filename order. Add a new file rather than editing an applied one.

## Tests

`npm test` uses the database in `DATABASE_URL`. Each test file creates a temporary
schema and drops it afterwards, so existing data is not touched. The database
user needs permission to create schemas.
