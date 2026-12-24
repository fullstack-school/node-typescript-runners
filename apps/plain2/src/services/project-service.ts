import { ForbiddenError, NotFoundError } from '../errors.ts';
import type { Project, User } from '../models.ts';
import type { ProjectRepository } from '../repositories/project-repository.ts';

export class ProjectService {
  readonly #projects: ProjectRepository;

  constructor(projects: ProjectRepository) {
    this.#projects = projects;
  }

  create(owner: User, name: string): Promise<Project> {
    return this.#projects.create(name, owner.id);
  }

  async delete(actor: User, projectId: string): Promise<void> {
    const project = await this.#projects.findById(projectId);
    if (!project) throw new NotFoundError('Project');
    if (actor.role !== 'admin' && project.ownerId !== actor.id) {
      throw new ForbiddenError('Only an admin or the project owner can delete this project');
    }
    await this.#projects.delete(projectId);
  }
}
