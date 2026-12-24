import { ForbiddenError, NotFoundError } from '../errors.ts';
import type { ProjectRepository } from '../repositories/project-repository.ts';
import type { Project, User } from '../types.ts';
import type { CreateProjectInput } from '../validation.ts';

export class ProjectService {
  readonly #projects: ProjectRepository;

  constructor(projects: ProjectRepository) {
    this.#projects = projects;
  }

  create(owner: User, input: CreateProjectInput): Promise<Project> {
    return this.#projects.create({ name: input.name, ownerId: owner.id });
  }

  async get(id: string): Promise<Project> {
    const project = await this.#projects.findById(id);
    if (!project) throw new NotFoundError('Project not found');
    return project;
  }

  async delete(actor: User, id: string): Promise<void> {
    const project = await this.get(id);
    if (actor.role !== 'admin' && actor.id !== project.ownerId) {
      throw new ForbiddenError('Only the project owner or an admin can delete this project');
    }
    if (!(await this.#projects.delete(id))) throw new NotFoundError('Project not found');
  }
}
