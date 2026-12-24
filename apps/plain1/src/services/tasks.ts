import { violatesConstraint } from '../db/pool.ts';
import { NotFoundError, ValidationError } from '../errors.ts';
import type { Page, PageRequest, Task, TaskStatus } from '../models.ts';
import type { NewTask, TaskChanges, TaskRepository } from '../repositories/tasks.ts';
import type { ProjectService } from './projects.ts';

export class TaskService {
  readonly #tasks: TaskRepository;
  readonly #projects: ProjectService;

  constructor(tasks: TaskRepository, projects: ProjectService) {
    this.#tasks = tasks;
    this.#projects = projects;
  }

  async create(projectId: string, task: NewTask): Promise<Task> {
    return translateMissingReferences(() => this.#tasks.create(projectId, task));
  }

  async list(projectId: string, request: PageRequest, status?: TaskStatus): Promise<Page<Task>> {
    await this.#projects.get(projectId);
    return this.#tasks.list(projectId, request, status);
  }

  async update(projectId: string, taskId: string, changes: TaskChanges): Promise<Task> {
    const task = await translateMissingReferences(() => this.#tasks.update(projectId, taskId, changes));
    if (!task) throw new NotFoundError('Task not found');
    return task;
  }
}

/** Relies on the foreign keys rather than checking first, which would race with deletes. */
async function translateMissingReferences<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (violatesConstraint(error, 'tasks_project_id_fkey')) throw new NotFoundError('Project not found');
    if (violatesConstraint(error, 'tasks_assignee_id_fkey')) {
      throw new ValidationError([{ path: 'assigneeId', message: 'User does not exist' }]);
    }
    throw error;
  }
}
