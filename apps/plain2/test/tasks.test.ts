import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { startTestApp } from './helpers.ts';

const { request, createUser, createProject } = await startTestApp();
const owner = await createUser();
const teammate = await createUser();
const MISSING_ID = '00000000-0000-4000-8000-000000000000';

describe('POST /projects/:projectId/tasks', async () => {
  const projectId = await createProject(owner);
  const create = (body: unknown, token = owner.token, project = projectId) =>
    request('POST', `/projects/${project}/tasks`, { token, body });

  test('creates a task with every field', async () => {
    const task = {
      title: 'Write docs',
      dueDate: '2028-02-29',
      status: 'in_progress',
      priority: 'high',
      assigneeId: teammate.id,
    };
    const res = await create(task);
    assert.equal(res.status, 201);
    const { id, createdAt, ...rest } = res.body;
    assert.deepEqual(rest, { ...task, projectId });
    assert.equal(typeof id, 'string');
    assert.ok(!Number.isNaN(Date.parse(createdAt)));
  });

  test('fills in defaults when only a title is given', async () => {
    const res = await create({ title: 'Minimal' });
    assert.equal(res.status, 201);
    assert.equal(res.body.status, 'todo');
    assert.equal(res.body.priority, 'medium');
    assert.equal(res.body.dueDate, null);
    assert.equal(res.body.assigneeId, null);
  });

  test("lets any team member add tasks to someone else's project", async () => {
    assert.equal((await create({ title: 'Helping out' }, teammate.token)).status, 201);
  });

  test('stores SQL in a title as plain text', async () => {
    const title = "'); DROP TABLE tasks; --";
    assert.equal((await create({ title })).body.title, title);
  });

  test('returns 404 for a project that does not exist', async () => {
    const res = await create({ title: 'T' }, owner.token, MISSING_ID);
    assert.equal(res.status, 404);
    assert.equal(res.body.error.message, 'Project not found');
  });

  const invalid: [string, Record<string, unknown>, string][] = [
    ['a missing title', { title: undefined }, 'title'],
    ['a blank title', { title: ' ' }, 'title'],
    ['an oversized title', { title: 'x'.repeat(501) }, 'title'],
    ['a title with a NUL character', { title: 'a\0b' }, 'title'],
    ['an unknown status', { status: 'blocked' }, 'status'],
    ['an unknown priority', { priority: 'urgent' }, 'priority'],
    ['a date that does not exist', { dueDate: '2027-02-29' }, 'dueDate'],
    ['a date with a time', { dueDate: '2027-01-01T00:00:00Z' }, 'dueDate'],
    ['a year PostgreSQL cannot store', { dueDate: '0000-01-01' }, 'dueDate'],
    ['a malformed assignee', { assigneeId: 'bob' }, 'assigneeId'],
    ['an assignee who does not exist', { assigneeId: MISSING_ID }, 'assigneeId'],
    ['an unknown field', { colour: 'red' }, ''],
  ];
  for (const [name, fields, path] of invalid) {
    test(`rejects ${name}`, async () => {
      const res = await create({ title: 'T', ...fields });
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, 'VALIDATION_ERROR');
      assert.deepEqual(res.body.error.details.map((issue: { path: string }) => issue.path), [path]);
    });
  }
});

describe('GET /projects/:projectId/tasks', async () => {
  const projectId = await createProject(owner);
  const otherProjectId = await createProject(owner);
  // T1..T7 in creation order: T1, T4 and T7 are done, the rest are todo.
  for (let i = 1; i <= 7; i++) {
    await request('POST', `/projects/${projectId}/tasks`, {
      token: owner.token,
      body: { title: `T${i}`, status: i % 3 === 1 ? 'done' : 'todo', dueDate: '2027-01-31' },
    });
  }
  await request('POST', `/projects/${otherProjectId}/tasks`, {
    token: owner.token,
    body: { title: 'Elsewhere' },
  });

  const list = (query = '', project = projectId) =>
    request('GET', `/projects/${project}/tasks${query}`, { token: teammate.token });
  const titles = (body: { data: { title: string }[] }) => body.data.map((task) => task.title);

  test("lists only this project's tasks, oldest first", async () => {
    const res = await list();
    assert.equal(res.status, 200);
    assert.deepEqual(titles(res.body), ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']);
    assert.deepEqual(res.body.pagination, { page: 1, limit: 20, total: 7, totalPages: 1 });
    assert.equal(res.body.data[0].dueDate, '2027-01-31');
  });

  test('filters by status', async () => {
    const res = await list('?status=done');
    assert.deepEqual(titles(res.body), ['T1', 'T4', 'T7']);
    assert.equal(res.body.pagination.total, 3);
    assert.deepEqual((await list('?status=in_progress')).body, {
      data: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    });
  });

  test('splits results into pages without gaps or repeats', async () => {
    const pages = [await list('?limit=3'), await list('?limit=3&page=2'), await list('?limit=3&page=3')];
    assert.deepEqual(pages.map((res) => titles(res.body)), [['T1', 'T2', 'T3'], ['T4', 'T5', 'T6'], ['T7']]);
    assert.deepEqual(pages[1]!.body.pagination, { page: 2, limit: 3, total: 7, totalPages: 3 });
  });

  test('paginates filtered results', async () => {
    const res = await list('?status=done&limit=2&page=2');
    assert.deepEqual(titles(res.body), ['T7']);
    assert.deepEqual(res.body.pagination, { page: 2, limit: 2, total: 3, totalPages: 2 });
  });

  test('returns an empty page past the end, keeping the total', async () => {
    const res = await list('?page=1000000&limit=100');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data, []);
    assert.equal(res.body.pagination.total, 7);
  });

  test('returns 404 for a project that does not exist', async () => {
    assert.equal((await list('', MISSING_ID)).status, 404);
  });

  test('rejects a malformed project id', async () => {
    assert.equal((await list('', 'nope')).status, 400);
  });

  const badQueries = [
    'status=blocked',
    'status=todo&status=done',
    'page=0',
    'page=-1',
    'page=1.5',
    'page=abc',
    'page=',
    'page=1000001',
    'limit=0',
    'limit=101',
    `limit=${'9'.repeat(400)}`,
    'stauts=done',
  ];
  for (const query of badQueries) {
    test(`rejects ?${query.slice(0, 30)}`, async () => {
      const res = await list(`?${query}`);
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    });
  }
});
