import express, { type Express } from 'express';
import type { Pool } from 'pg';
import { NotFoundError } from './errors.ts';
import { authenticate } from './http/authenticate.ts';
import { errorHandler } from './http/error-handler.ts';
import { ProjectRepository } from './repositories/projects.ts';
import { TaskRepository } from './repositories/tasks.ts';
import { UserRepository } from './repositories/users.ts';
import { authRoutes } from './routes/auth.ts';
import { healthRoutes } from './routes/health.ts';
import { projectRoutes } from './routes/projects.ts';
import { taskRoutes } from './routes/tasks.ts';
import { AuthService, type JwtSettings } from './services/auth.ts';
import { ProjectService } from './services/projects.ts';
import { TaskService } from './services/tasks.ts';

export interface AppOptions {
  pool: Pool;
  jwt: JwtSettings;
  logError?: (error: unknown) => void;
}

export function createApp({ pool, jwt, logError = console.error }: AppOptions): Express {
  const auth = new AuthService(new UserRepository(pool), jwt);
  const projects = new ProjectService(new ProjectRepository(pool));
  const tasks = new TaskService(new TaskRepository(pool), projects);

  const app = express();
  app.disable('x-powered-by');
  app.use(healthRoutes(() => pool.query('SELECT 1'), logError));
  app.use(express.json());
  app.use(authRoutes(auth));
  app.use('/projects', authenticate(auth));
  app.use(projectRoutes(projects));
  app.use(taskRoutes(tasks));
  app.use(() => {
    throw new NotFoundError('Route not found');
  });
  app.use(errorHandler(logError));
  return app;
}
