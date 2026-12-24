import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { startTestApp, type TestApp } from './helpers.ts';

let app: TestApp;
let token: string;
let userId: string;
before(async () => {
  app = await startTestApp();
  const session = await app.signup();
  token = session.token;
  userId = session.user.id;
});
after(() => app.close());

const addTask = (projectId: string, body: unknown, as = token) =>
  app.request('POST', `/projects/${projectId}/tasks`, { token: as, body });

const listTasks = (projectId: string, query = '') =>
  app.request('GET', `/projects/${projectId}/tasks${query}`, { token });

const titles = (body: { data: { title: string }[] }) => body.data.map((task) => task.title);

describe('POST /projects/:projectId/tasks', () => {
  test('creates a task with every field', async () => {
    const projectId = await app.createProject(token);
    const input = {
      title: 'Write docs',
      dueDate: '2028-02-29',
      status: 'in_progress',
      priority: 'high',
      assigneeId: userId,
    };
    const res = await addTask(projectId, input);
    assert.equal(res.status, 201);
    const { id, createdAt, ...rest } = res.body;
    assert.deepEqual(rest, { ...input, projectId });
    assert.ok(id && createdAt);
    assert.deepEqual((await listTasks(projectId)).body.data, [res.body]);
  });

  test('applies defaults when only a title is given', async () => {
    const projectId = await app.createProject(token);
    const { status, body } = await addTask(projectId, { title: 'Minimal' });
    assert.equal(status, 201);
    assert.equal(body.status, 'todo');
    assert.equal(body.priority, 'medium');
    assert.equal(body.dueDate, null);
    assert.equal(body.assigneeId, null);
  });

  test("lets a team member add to a project they don't own", async () => {
    const projectId = await app.createProject(token);
    const other = await app.signup();
    assert.equal((await addTask(projectId, { title: 'Help' }, other.token)).status, 201);
  });

  test('stores SQL-like text literally', async () => {
    const projectId = await app.createProject(token);
    const title = "'); DROP TABLE tasks; --";
    assert.equal((await addTask(projectId, { title })).body.title, title);
    assert.equal((await listTasks(projectId)).status, 200);
  });

  for (const [label, body, path] of [
    ['a missing title', {}, 'title'],
    ['a blank title', { title: '  ' }, 'title'],
    ['an overlong title', { title: 'x'.repeat(201) }, 'title'],
    ['a NUL in the title', { title: 'a\0b' }, 'title'],
    ['an unknown status', { title: 'T', status: 'blocked' }, 'status'],
    ['an unknown priority', { title: 'T', priority: 'urgent' }, 'priority'],
    ['an impossible date', { title: 'T', dueDate: '2027-02-29' }, 'dueDate'],
    ['a date with a time', { title: 'T', dueDate: '2027-01-01T00:00:00Z' }, 'dueDate'],
    ['year zero', { title: 'T', dueDate: '0000-01-01' }, 'dueDate'],
    ['a malformed assignee', { title: 'T', assigneeId: 'bob' }, 'assigneeId'],
    ['a nonexistent assignee', { title: 'T', assigneeId: randomUUID() }, 'assigneeId'],
    ['an unknown field', { title: 'T', colour: 'red' }, ''],
  ] as const) {
    test(`rejects ${label}`, async () => {
      const projectId = await app.createProject(token);
      const res = await addTask(projectId, body);
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, 'VALIDATION_ERROR');
      assert.equal(res.body.error.details[0].path, path);
      assert.equal((await listTasks(projectId)).body.pagination.total, 0);
    });
  }

  test('returns 404 for an unknown project', async () => {
    const res = await addTask(randomUUID(), { title: 'T' });
    assert.equal(res.status, 404);
  });
});

describe('GET /projects/:projectId/tasks', () => {
  let projectId: string;
  before(async () => {
    projectId = await app.createProject(token);
    for (const [title, status] of [
      ['1', 'todo'],
      ['2', 'done'],
      ['3', 'todo'],
      ['4', 'in_progress'],
      ['5', 'todo'],
    ]) {
      assert.equal((await addTask(projectId, { title, status })).status, 201);
    }
    // A task elsewhere, which must never show up in these results.
    await addTask(await app.createProject(token), { title: 'elsewhere' });
  });

  test('lists only this project, oldest first, with default paging', async () => {
    const { status, body } = await listTasks(projectId);
    assert.equal(status, 200);
    assert.deepEqual(titles(body), ['1', '2', '3', '4', '5']);
    assert.deepEqual(body.pagination, { page: 1, limit: 20, total: 5, totalPages: 1 });
  });

  test('filters by status', async () => {
    assert.deepEqual(titles((await listTasks(projectId, '?status=todo')).body), ['1', '3', '5']);
    assert.deepEqual(titles((await listTasks(projectId, '?status=done')).body), ['2']);
    assert.deepEqual(titles((await listTasks(projectId, '?status=in_progress')).body), ['4']);
  });

  test('pages cover every task exactly once', async () => {
    const pages = [];
    for (const page of [1, 2, 3]) {
      const { body } = await listTasks(projectId, `?limit=2&page=${page}`);
      assert.deepEqual(body.pagination, { page, limit: 2, total: 5, totalPages: 3 });
      pages.push(titles(body));
    }
    assert.deepEqual(pages, [['1', '2'], ['3', '4'], ['5']]);
  });

  test('combines filtering and paging', async () => {
    const { body } = await listTasks(projectId, '?status=todo&limit=2&page=2');
    assert.deepEqual(titles(body), ['5']);
    assert.deepEqual(body.pagination, { page: 2, limit: 2, total: 3, totalPages: 2 });
  });

  test('a page past the end is empty', async () => {
    const { status, body } = await listTasks(projectId, '?page=99');
    assert.equal(status, 200);
    assert.deepEqual(body.data, []);
    assert.equal(body.pagination.total, 5);
  });

  test('an empty project has zero pages', async () => {
    const { body } = await listTasks(await app.createProject(token));
    assert.deepEqual(body, {
      data: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    });
  });

  test('accepts the largest allowed page and limit', async () => {
    assert.equal((await listTasks(projectId, '?page=1000000&limit=100')).status, 200);
  });

  for (const query of [
    'status=blocked',
    'status=',
    'status=todo&status=done',
    'page=0',
    'page=-1',
    'page=1.5',
    'page=abc',
    'page=1000001',
    'limit=0',
    'limit=101',
    'limit=',
  ]) {
    test(`rejects ?${query}`, async () => {
      const res = await listTasks(projectId, `?${query}`);
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    });
  }

  test('returns 404 for an unknown project', async () => {
    assert.equal((await listTasks(randomUUID())).status, 404);
  });
});
