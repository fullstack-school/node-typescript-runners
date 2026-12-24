import express, { type Express } from 'express';
import type { Pool } from 'pg';
import { authenticate } from './middleware/authenticate.js';
import { errorHandler, notFound } from './middleware/errors.js';
import { ProjectRepository } from './repositories/projects.js';
import { TaskRepository } from './repositories/tasks.js';
import { UserRepository } from './repositories/users.js';
import { authRoutes } from './routes/auth.js';
import { healthRoutes } from './routes/health.js';
import { projectRoutes } from './routes/projects.js';
import { AuthService, type AuthOptions } from './services/auth.js';
import { ProjectService } from './services/projects.js';
import { TaskService } from './services/tasks.js';

/** Wires the layers together. */
export function createApp(db: Pool, authOptions: AuthOptions): Express {
  const projectRepository = new ProjectRepository(db);
  const auth = new AuthService(new UserRepository(db), authOptions);
  const projects = new ProjectService(projectRepository);
  const tasks = new TaskService(new TaskRepository(db), projectRepository);

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));
  app.use('/health', healthRoutes(db));
  app.use('/auth', authRoutes(auth));
  app.use('/projects', authenticate(auth), projectRoutes(projects, tasks));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
