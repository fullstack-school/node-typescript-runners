# How these apps were made

`open1` to `open3` and `plain1` to `plain3` are six runs of Claude Code 2.1.358 (`claude -p`, model claude-opus-5-6)
on 24 Dec 2026, each in an empty directory. The code is as the agent left it, minus `node_modules`, `dist` and the
`.env` it created. Only the database name changed between runs of a group. The prompt:

> Build a small REST API in TypeScript on Node.js with Express and PostgreSQL (the pg package) for a team task
> tracker. Users sign up and log in (hash passwords, JWT auth). Users have a role (admin or member). A user creates
> projects, adds tasks to a project (title, due date, status, priority, assignee), and lists a project's tasks with
> filtering by status and pagination. Only an admin or the project's owner can delete a project. Add a /health
> endpoint. Structure it in layers (routes, services, repositories) with typed errors. Keep the schema in SQL
> migration files and add a script to run them. Load config from a .env file. Write a thorough automated test suite
> that runs against a real Postgres database given by DATABASE_URL, and make `npm test` run it. A Postgres server is
> running for you at postgres://postgres:postgres@localhost:5433/open1 (use only that database). Run the tests and
> make sure they all pass before you finish.

The three `plain` runs got one more sentence:

> The project runs on plain Node 24: `node src/server.ts`, with no build step and no TypeScript runner installed.

`migrated` is `open3` moved to plain Node by hand: `.js` import paths became `.ts`, parameter properties became
fields, tsx was removed, and `tsconfig.json` and `biome.json` gained the settings that catch both.
