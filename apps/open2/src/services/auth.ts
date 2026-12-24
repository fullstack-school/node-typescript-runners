import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { UnauthorizedError } from '../errors.js';
import type { User } from '../models.js';
import type { UserRepository } from '../repositories/users.js';

export interface AuthOptions {
  jwtSecret: string;
  jwtExpiresInSeconds: number;
  bcryptRounds: number;
}

export interface Session {
  user: User;
  token: string;
}

export class AuthService {
  private readonly dummyHash: Promise<string>;

  constructor(
    private readonly users: UserRepository,
    private readonly options: AuthOptions,
  ) {
    this.dummyHash = bcrypt.hash('no-such-user', options.bcryptRounds);
  }

  async signup(input: { email: string; name: string; password: string }): Promise<Session> {
    const passwordHash = await bcrypt.hash(input.password, this.options.bcryptRounds);
    const user = await this.users.create({ email: input.email, name: input.name, passwordHash });
    return { user, token: this.issueToken(user) };
  }

  async login(input: { email: string; password: string }): Promise<Session> {
    const found = await this.users.findCredentials(input.email);
    // Always do one comparison, so timing doesn't reveal which emails exist.
    const matches = await bcrypt.compare(
      input.password,
      found?.passwordHash ?? (await this.dummyHash),
    );
    if (!found || !matches) throw new UnauthorizedError('Invalid email or password');
    return { user: found.user, token: this.issueToken(found.user) };
  }

  /**
   * Resolves a token to its user. The user is read from the database rather
   * than from token claims, so role changes apply immediately.
   */
  async authenticate(token: string): Promise<User> {
    let subject: string | undefined;
    try {
      const payload = jwt.verify(token, this.options.jwtSecret, { algorithms: ['HS256'] });
      if (typeof payload !== 'string') subject = payload.sub;
    } catch {
      // Reported below, the same way as every other bad token.
    }
    const user = subject ? await this.users.findById(subject) : undefined;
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
