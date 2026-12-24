import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { describe, test } from 'node:test';
import { assertError, startTestApp } from './helpers.ts';

const { pool, request, signUp, createProject } = await startTestApp();
const { user, token } = await signUp();
const teammate = await signUp();
const projectId = await createProject(token);
const tasksUrl = `/projects/${projectId}/tasks`;

async function createTask(body: Record<string, unknown> = {}, url = tasksUrl) {
  const reply = await request('POST', url, { token, body: { title: 'Task', ...body } });
  assert.equal(reply.status, 201, JSON.stringify(reply.body));
  return reply.body;
}

// Applies to both creating and updating.
const invalidFields: [string, Record<string, unknown>, string][] = [
  ['blank title', { title: ' ' }, 'title'],
  ['overlong title', { title: 'x'.repeat(501) }, 'title'],
  ['null title', { title: null }, 'title'],
  ['unknown status', { status: 'blocked' }, 'status'],
  ['unknown priority', { priority: 'urgent' }, 'priority'],
  ['impossible due date', { dueDate: '2027-02-30' }, 'dueDate'],
  ['due date in year zero', { dueDate: '0000-01-01' }, 'dueDate'],
  ['due date with a time', { dueDate: '2027-01-01T00:00:00Z' }, 'dueDate'],
  ['malformed assignee', { assigneeId: 'bob' }, 'assigneeId'],
  ['assignee that does not exist', { assigneeId: randomUUID() }, 'assigneeId'],
  ['unknown field', { projectId: randomUUID() }, ''],
];

describe('POST /projects/:projectId/tasks', () => {
  test('creates a task with every field', async () => {
    const fields = {
      title: 'Write docs',
      dueDate: '2027-03-31',
      status: 'in_progress',
      priority: 'high',
      assigneeId: teammate.user.id,
    };
    const { id, createdAt, updatedAt, ...rest } = await createTask(fields);
    assert.deepEqual(rest, { projectId, ...fields });
    assert.ok(id && createdAt && updatedAt);
  });

  test('applies defaults when only a title is given', async () => {
    const task = await createTask();
    assert.equal(task.status, 'todo');
    assert.equal(task.priority, 'medium');
    assert.equal(task.dueDate, null);
    assert.equal(task.assigneeId, null);
  });

  test('lets any team member add tasks', async () => {
    const reply = await request('POST', tasksUrl, { token: teammate.token, body: { title: 'Help' } });
    assert.equal(reply.status, 201);
  });

  test('rejects a missing title', async () => {
    assertError(await request('POST', tasksUrl, { token, body: {} }), 400, 'VALIDATION_ERROR', 'title');
  });

  for (const [name, fields, path] of invalidFields) {
    test(`rejects ${name}`, async () => {
      const reply = await request('POST', tasksUrl, { token, body: { title: 'Task', ...fields } });
      assertError(reply, 400, 'VALIDATION_ERROR', path);
    });
  }

  test('returns 404 for an unknown project', async () => {
    const reply = await request('POST', `/projects/${randomUUID()}/tasks`, { token, body: { title: 'Task' } });
    assertError(reply, 404, 'NOT_FOUND');
  });
});

describe('GET /projects/:projectId/tasks', async () => {
  const listUrl = `/projects/${await createProject(token)}/tasks`;
  const ids: Record<string, string[]> = { todo: [], in_progress: [], done: [] };
  const allIds: string[] = [];
  for (const status of ['todo', 'done', 'todo', 'in_progress', 'todo']) {
    const { id } = await createTask({ status }, listUrl);
    ids[status]!.push(id);
    allIds.push(id);
  }
  const list = (query = '') => request('GET', listUrl + query, { token });
  const idsOf = (reply: { body: { data: { id: string }[] } }) => reply.body.data.map((task) => task.id);

  test("lists only this project's tasks, oldest first", async () => {
    const reply = await list();
    assert.equal(reply.status, 200);
    assert.deepEqual(idsOf(reply), allIds);
    assert.deepEqual(reply.body.pagination, { page: 1, limit: 20, total: 5, totalPages: 1 });
  });

  test('filters by each status', async () => {
    for (const [status, expected] of Object.entries(ids)) {
      const reply = await list(`?status=${status}`);
      assert.deepEqual(idsOf(reply), expected);
      assert.equal(reply.body.pagination.total, expected.length);
    }
  });

  test('covers every task exactly once across pages', async () => {
    const pages = await Promise.all([1, 2, 3].map((page) => list(`?limit=2&page=${page}`)));
    assert.deepEqual(pages.flatMap(idsOf), allIds);
    assert.deepEqual(pages[2]!.body.pagination, { page: 3, limit: 2, total: 5, totalPages: 3 });
  });

  test('combines the filter with pagination', async () => {
    const reply = await list('?status=todo&limit=2&page=2');
    assert.deepEqual(idsOf(reply), ids.todo!.slice(2));
    assert.deepEqual(reply.body.pagination, { page: 2, limit: 2, total: 3, totalPages: 2 });
  });

  test('returns an empty page past the end, still with the total', async () => {
    const reply = await list('?page=99');
    assert.deepEqual(reply.body.data, []);
    assert.equal(reply.body.pagination.total, 5);
  });

  test('handles a project without tasks', async () => {
    const reply = await request('GET', `/projects/${await createProject(token)}/tasks`, { token });
    assert.deepEqual(reply.body, { data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } });
  });

  for (const [query, path] of [
    ['status=blocked', 'status'],
    ['status=todo&status=done', 'status'],
    ['page=0', 'page'],
    ['page=-1', 'page'],
    ['page=1.5', 'page'],
    ['page=99999999999999999999', 'page'],
    ['limit=0', 'limit'],
    ['limit=101', 'limit'],
    ['limit=', 'limit'],
    ['limit=abc', 'limit'],
  ] as const) {
    test(`rejects ?${query}`, async () => {
      assertError(await list(`?${query}`), 400, 'VALIDATION_ERROR', path);
    });
  }

  test('returns 404 for an unknown project', async () => {
    assertError(await request('GET', `/projects/${randomUUID()}/tasks`, { token }), 404, 'NOT_FOUND');
  });
});

describe('PATCH /projects/:projectId/tasks/:taskId', () => {
  const patch = (id: string, body: unknown, url = tasksUrl) => request('PATCH', `${url}/${id}`, { token, body });

  test('changes only the given fields', async () => {
    const task = await createTask({ dueDate: '2027-01-01', priority: 'low', assigneeId: user.id });
    const reply = await patch(task.id, { status: 'done' });
    assert.equal(reply.status, 200);
    const { updatedAt, ...rest } = reply.body;
    const { updatedAt: previouslyUpdatedAt, ...before } = task;
    assert.deepEqual(rest, { ...before, status: 'done' });
    assert.ok(updatedAt >= previouslyUpdatedAt);
  });

  test('changes every field, and clears the nullable ones', async () => {
    const { id } = await createTask();
    const fields = {
      title: 'New',
      dueDate: '2028-02-29',
      status: 'in_progress',
      priority: 'high',
      assigneeId: teammate.user.id,
    };
    assert.partialDeepStrictEqual((await patch(id, fields)).body, fields);
    const cleared = { dueDate: null, assigneeId: null };
    assert.partialDeepStrictEqual((await patch(id, cleared)).body, { ...fields, ...cleared });
  });

  test('keeps concurrent edits to different fields', async () => {
    const { id } = await createTask();
    await Promise.all([patch(id, { title: 'Renamed' }), patch(id, { status: 'done' })]);
    const { rows } = await pool.query('SELECT title, status FROM tasks WHERE id = $1', [id]);
    assert.deepEqual(rows, [{ title: 'Renamed', status: 'done' }]);
  });

  for (const [name, fields, path] of [...invalidFields, ['empty update', {}, ''] as const]) {
    test(`rejects ${name}`, async () => {
      const { id } = await createTask();
      assertError(await patch(id, fields), 400, 'VALIDATION_ERROR', path);
    });
  }

  test('returns 404 for an unknown task or one in another project', async () => {
    const { id } = await createTask();
    const otherUrl = `/projects/${await createProject(token)}/tasks`;
    assertError(await patch(randomUUID(), { status: 'done' }), 404, 'NOT_FOUND');
    assertError(await patch(id, { status: 'done' }, otherUrl), 404, 'NOT_FOUND');
  });
});

test('deleting a user leaves their tasks unassigned', async () => {
  const leaver = await signUp();
  const { id } = await createTask({ assigneeId: leaver.user.id });
  await pool.query('DELETE FROM users WHERE id = $1', [leaver.user.id]);
  const { rows } = await pool.query('SELECT assignee_id FROM tasks WHERE id = $1', [id]);
  assert.deepEqual(rows, [{ assignee_id: null }]);
});
