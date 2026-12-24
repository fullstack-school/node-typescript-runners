import jwt from 'jsonwebtoken';
import { UnauthorizedError } from '../errors/errors.ts';
import type { User, UserRepository } from '../repositories/userRepository.ts';
import { hashPassword, verifyPassword } from './password.ts';

export interface AuthResult {
  user: User;
  token: string;
}

export class AuthService {
  // Checked when the email is unknown, so response time does not reveal who has an account.
  private readonly dummyHash = hashPassword('no such user');

  private readonly users: UserRepository;
  private readonly options: { jwtSecret: string; jwtExpiresInSeconds: number };

  constructor(users: UserRepository, options: { jwtSecret: string; jwtExpiresInSeconds: number }) {
    this.users = users;
    this.options = options;
  }

  async signUp(input: { email: string; name: string; password: string }): Promise<AuthResult> {
    const passwordHash = await hashPassword(input.password);
    const user = await this.users.create({ email: input.email, name: input.name, passwordHash });
    return { user, token: this.issueToken(user) };
  }

  async logIn(input: { email: string; password: string }): Promise<AuthResult> {
    const found = await this.users.findCredentials(input.email);
    const matches = await verifyPassword(input.password, found?.passwordHash ?? (await this.dummyHash));
    if (!found || !matches) throw new UnauthorizedError('Invalid email or password');
    return { user: found.user, token: this.issueToken(found.user) };
  }

  /** Reloads the user, so role changes and removed accounts take effect immediately. */
  async authenticate(token: string): Promise<User> {
    let subject: unknown;
    try {
      subject = jwt.verify(token, this.options.jwtSecret, { algorithms: ['HS256'] }).sub;
    } catch {
      throw new UnauthorizedError('Invalid or expired token');
    }
    const user = typeof subject === 'string' ? await this.users.findById(subject) : undefined;
    if (!user) throw new UnauthorizedError('Invalid or expired token');
    return user;
  }

  private issueToken(user: User): string {
    return jwt.sign({}, this.options.jwtSecret, {
      algorithm: 'HS256',
      subject: user.id,
      expiresIn: this.options.jwtExpiresInSeconds,
    });
  }
}
