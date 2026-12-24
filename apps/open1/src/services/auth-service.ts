import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { UnauthorizedError, ValidationError } from '../errors.js';
import type { UserRepository } from '../repositories/user-repository.js';
import type { User } from '../types.js';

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
  private readonly dummyHash: string;

  constructor(
    private readonly users: UserRepository,
    private readonly options: AuthOptions,
  ) {
    this.dummyHash = bcrypt.hashSync('no such user', options.bcryptRounds);
  }

  async signUp(input: { email: string; name: string; password: string }): Promise<Session> {
    // bcrypt silently ignores everything past 72 bytes.
    if (bcrypt.truncates(input.password)) {
      throw new ValidationError('Invalid request', [
        { field: 'password', message: 'Must be at most 72 bytes' },
      ]);
    }
    const passwordHash = await bcrypt.hash(input.password, this.options.bcryptRounds);
    const user = await this.users.create({ email: input.email, name: input.name, passwordHash });
    return { user, token: this.issueToken(user) };
  }

  async logIn(input: { email: string; password: string }): Promise<Session> {
    const found = await this.users.findCredentials(input.email);
    // Always compare, so response time does not reveal which emails exist.
    const matches = await bcrypt.compare(input.password, found?.passwordHash ?? this.dummyHash);
    if (!found || !matches || bcrypt.truncates(input.password)) {
      throw new UnauthorizedError('Invalid email or password');
    }
    return { user: found.user, token: this.issueToken(found.user) };
  }

  /** Loads the user on every call, so role changes apply to tokens already issued. */
  async authenticate(token: string): Promise<User> {
    const user = await this.users.findById(this.verifyToken(token));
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

  private verifyToken(token: string): string {
    try {
      const { sub } = jwt.verify(token, this.options.jwtSecret, { algorithms: ['HS256'] });
      if (typeof sub === 'string') return sub;
    } catch {
      // Reported below; the reason is not disclosed to the client.
    }
    throw new UnauthorizedError('Invalid or expired token');
  }
}
