import express, { type Express } from 'express';
import type { Pool } from 'pg';
import { authenticate } from './middleware/authenticate.ts';
import { errorHandler, notFound } from './middleware/error-handler.ts';
import { ProjectRepository } from './repositories/project-repository.ts';
import { TaskRepository } from './repositories/task-repository.ts';
import { UserRepository } from './repositories/user-repository.ts';
import { authRoutes } from './routes/auth-routes.ts';
import { healthRoutes } from './routes/health-routes.ts';
import { projectRoutes } from './routes/project-routes.ts';
import { AuthService, type JwtSettings } from './services/auth-service.ts';
import { ProjectService } from './services/project-service.ts';
import { TaskService } from './services/task-service.ts';

export function createApp(pool: Pool, settings: JwtSettings): Express {
  const auth = new AuthService(new UserRepository(pool), settings);
  const projects = new ProjectService(new ProjectRepository(pool));
  const tasks = new TaskService(new TaskRepository(pool), projects);

  const app = express();
  app.disable('x-powered-by');
  app.use('/health', healthRoutes(pool));
  app.use('/auth', express.json(), authRoutes(auth));
  // Authenticate first, so bodies from anonymous clients are never parsed.
  app.use('/projects', authenticate(auth), express.json(), projectRoutes(projects, tasks));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
