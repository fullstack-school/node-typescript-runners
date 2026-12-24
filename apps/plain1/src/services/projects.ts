import { ForbiddenError, NotFoundError } from '../errors.ts';
import type { Page, PageRequest, Project, User } from '../models.ts';
import type { ProjectRepository } from '../repositories/projects.ts';

export class ProjectService {
  readonly #projects: ProjectRepository;

  constructor(projects: ProjectRepository) {
    this.#projects = projects;
  }

  create(owner: User, name: string): Promise<Project> {
    return this.#projects.create(name, owner.id);
  }

  list(request: PageRequest): Promise<Page<Project>> {
    return this.#projects.list(request);
  }

  async get(id: string): Promise<Project> {
    const project = await this.#projects.findById(id);
    if (!project) throw new NotFoundError('Project not found');
    return project;
  }

  async delete(actor: User, id: string): Promise<void> {
    const project = await this.get(id);
    if (actor.role !== 'admin' && project.ownerId !== actor.id) {
      throw new ForbiddenError('Only an admin or the project owner can delete this project');
    }
    if (!(await this.#projects.delete(id))) throw new NotFoundError('Project not found');
  }
}
