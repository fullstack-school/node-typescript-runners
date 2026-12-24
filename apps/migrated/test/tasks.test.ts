import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NotFoundError } from '../src/errors/errors.ts';
import { TaskRepository } from '../src/repositories/taskRepository.ts';
import { type Session, TestApi } from './helpers.ts';

let api: TestApi;
let owner: Session;
let teammate: Session;
let projectId: string;
beforeAll(async () => {
  api = await TestApi.start();
  owner = await api.signUp();
  teammate = await api.signUp();
  projectId = await api.createProject(owner);
});
afterAll(() => api?.stop());

describe('POST /projects/:projectId/tasks', () => {
  const create = (body: object, session = owner, project = projectId) =>
    api.post(`/projects/${project}/tasks`, session, body);

  it('creates a task with every field', async () => {
    const task = {
      title: 'Write docs',
      dueDate: '2028-02-29',
      status: 'in_progress',
      priority: 'high',
      assigneeId: teammate.user.id,
    };
    const res = await create(task);
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      ...task,
      id: expect.any(String),
      projectId,
      createdAt: expect.any(String),
    });
  });

  it('applies defaults when only a title is given', async () => {
    const res = await create({ title: 'Minimal' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      dueDate: null,
      status: 'todo',
      priority: 'medium',
      assigneeId: null,
    });
  });

  it('lets a teammate add a task to a project they do not own', async () => {
    await create({ title: 'From a teammate' }, teammate).expect(201);
  });

  it.each([
    ['missing title', { title: undefined }, 'title'],
    ['blank title', { title: ' ' }, 'title'],
    ['overlong title', { title: 'x'.repeat(201) }, 'title'],
    ['unknown status', { status: 'blocked' }, 'status'],
    ['unknown priority', { priority: 'urgent' }, 'priority'],
    ['impossible date', { dueDate: '2027-02-29' }, 'dueDate'],
    ['year zero', { dueDate: '0000-01-01' }, 'dueDate'],
    ['timestamp as date', { dueDate: '2027-01-01T00:00:00Z' }, 'dueDate'],
    ['malformed assignee', { assigneeId: 'bob' }, 'assigneeId'],
    ['nonexistent assignee', { assigneeId: randomUUID() }, 'assigneeId'],
  ])('rejects %s', async (_label, override, path) => {
    const res = await create({ title: 'T', ...override });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details[0].path).toBe(path);
  });

  it('returns 404 for an unknown project and 400 for a malformed id', async () => {
    await create({ title: 'T' }, owner, randomUUID()).expect(404);
    await create({ title: 'T' }, owner, 'abc').expect(400);
  });

  it('reports a project deleted mid-request as not found', async () => {
    const insert = new TaskRepository(api.pool).create(randomUUID(), {
      title: 'T',
      dueDate: null,
      status: 'todo',
      priority: 'low',
      assigneeId: null,
    });
    await expect(insert).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('GET /projects/:projectId/tasks', () => {
  let listId: string;
  const list = (query = '', session = owner) =>
    api.get(`/projects/${listId}/tasks${query}`, session);
  const titles = (res: { body: { data: { title: string }[] } }) => res.body.data.map((t) => t.title);

  beforeAll(async () => {
    listId = await api.createProject(owner);
    const statuses = ['todo', 'done', 'todo', 'in_progress', 'todo'];
    for (const [i, status] of statuses.entries()) {
      await api
        .post(`/projects/${listId}/tasks`, owner, { title: `T${i + 1}`, status, dueDate: '2027-03-01' })
        .expect(201);
    }
  });

  it("returns only this project's tasks, newest first, with default paging", async () => {
    const res = await list();
    expect(res.status).toBe(200);
    expect(titles(res)).toEqual(['T5', 'T4', 'T3', 'T2', 'T1']);
    expect(res.body.pagination).toEqual({ page: 1, limit: 20, total: 5, totalPages: 1 });
    expect(res.body.data[0]).toMatchObject({ projectId: listId, dueDate: '2027-03-01' });
  });

  it('is visible to teammates', async () => {
    expect(titles(await list('', teammate))).toHaveLength(5);
  });

  it.each([
    ['todo', ['T5', 'T3', 'T1']],
    ['in_progress', ['T4']],
    ['done', ['T2']],
  ])('filters by status %s', async (status, expected) => {
    const res = await list(`?status=${status}`);
    expect(titles(res)).toEqual(expected);
    expect(res.body.pagination.total).toBe(expected.length);
  });

  it('splits results into pages', async () => {
    const pages = await Promise.all([1, 2, 3, 4].map((p) => list(`?limit=2&page=${p}`)));
    expect(pages.map(titles)).toEqual([['T5', 'T4'], ['T3', 'T2'], ['T1'], []]);
    for (const page of pages) {
      expect(page.body.pagination).toMatchObject({ limit: 2, total: 5, totalPages: 3 });
    }
  });

  it('combines filtering and paging', async () => {
    const res = await list('?status=todo&limit=2&page=2');
    expect(titles(res)).toEqual(['T1']);
    expect(res.body.pagination).toEqual({ page: 2, limit: 2, total: 3, totalPages: 2 });
  });

  it('pages without gaps or repeats when creation times are equal', async () => {
    const id = await api.createProject(owner);
    await api.pool.query(
      `INSERT INTO tasks (project_id, title, created_at)
       SELECT $1, 'S' || n, '2027-01-01' FROM generate_series(1, 9) n`,
      [id],
    );
    const seen = new Set<string>();
    for (const page of [1, 2, 3]) {
      const res = await api.get(`/projects/${id}/tasks?limit=3&page=${page}`, owner).expect(200);
      for (const title of titles(res)) seen.add(title);
    }
    expect(seen.size).toBe(9);
  });

  it('returns an empty page for a project without tasks', async () => {
    const id = await api.createProject(owner);
    const res = await api.get(`/projects/${id}/tasks`, owner).expect(200);
    expect(res.body).toEqual({
      data: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    });
  });

  it.each([
    'status=blocked',
    'status=',
    'status=todo&status=done',
    'page=0',
    'page=-1',
    'page=1.5',
    'page=abc',
    'page=99999999999999999999',
    'limit=0',
    'limit=101',
    'limit=',
  ])('rejects ?%s', async (query) => {
    const res = await list(`?${query}`);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 404 for an unknown project', async () => {
    await api.get(`/projects/${randomUUID()}/tasks`, owner).expect(404);
  });
});
