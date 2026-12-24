# Team task tracker API

TypeScript, Express 5 and PostgreSQL 13+ (`pg`). Needs Node 22.12 or later.

## Setup

```sh
npm install
cp .env.example .env     # then set DATABASE_URL and JWT_SECRET
npm run migrate
npm run dev              # or: npm run build && npm start
```

| Script | Purpose |
| --- | --- |
| `npm run migrate` | Apply pending files from `migrations/`, in filename order, in one transaction |
| `npm run set-role -- <email> <admin\|member>` | Change a user's role |
| `npm test` | Run the test suite against `DATABASE_URL` |
| `npm run typecheck` | Type-check source and tests |

Everyone signs up as a member; the first admin has to be made with `set-role`.

Tests create temporary `test_*` schemas in the `DATABASE_URL` database and drop them
afterwards. They don't touch existing tables, but the database user must be allowed to
create schemas.

## API

Bodies are JSON. `/projects` routes need `Authorization: Bearer <token>`.

| Route | Body or query | Success |
| --- | --- | --- |
| `GET /health` | | 200, or 503 if the database is down |
| `POST /auth/signup` | `email`, `name`, `password` (8+ characters, at most 72 bytes) | 201 `{ user, token }` |
| `POST /auth/login` | `email`, `password` | 200 `{ user, token }` |
| `POST /projects` | `name`, `description?` | 201 project |
| `DELETE /projects/:projectId` | | 204; admin or owner only; deletes its tasks too |
| `POST /projects/:projectId/tasks` | `title`, `status?`, `priority?`, `dueDate?`, `assigneeId?` | 201 task |
| `GET /projects/:projectId/tasks` | `status?`, `page?` (1), `limit?` (20, max 100) | 200 `{ data, pagination }` |

- `status`: `todo` (default), `in_progress`, `done`
- `priority`: `low`, `medium` (default), `high`
- `dueDate`: `YYYY-MM-DD`

There is no project membership: any logged-in user can add tasks to and list tasks of any
project.

Errors look like `{ "error": { "code", "message", "details?" } }`, where `details` lists
the invalid fields.

## Layout

- `src/routes`: HTTP and input validation
- `src/services`: business rules and permissions
- `src/repositories`: SQL
- `src/errors.ts`: typed errors, turned into responses by `src/middleware/errors.ts`
- `src/app.ts`: wires the layers together
