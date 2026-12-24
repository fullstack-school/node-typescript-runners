import jwt from 'jsonwebtoken';
import { violatesConstraint } from '../db/pool.ts';
import { ConflictError, UnauthorizedError } from '../errors.ts';
import type { User } from '../models.ts';
import type { UserRepository } from '../repositories/users.ts';
import { hashPassword, verifyPassword } from './passwords.ts';

export interface JwtSettings {
  secret: string;
  ttlSeconds: number;
}

export interface Session {
  user: User;
  token: string;
}

export class AuthService {
  readonly #users: UserRepository;
  readonly #jwt: JwtSettings;
  #decoyHash: Promise<string> | undefined;

  constructor(users: UserRepository, jwtSettings: JwtSettings) {
    this.#users = users;
    this.#jwt = jwtSettings;
  }

  async signUp(email: string, password: string): Promise<Session> {
    const passwordHash = await hashPassword(password);
    try {
      return this.#startSession(await this.#users.create(email, passwordHash));
    } catch (error) {
      if (violatesConstraint(error, 'users_email_key')) {
        throw new ConflictError('Email is already registered');
      }
      throw error;
    }
  }

  async logIn(email: string, password: string): Promise<Session> {
    const found = await this.#users.findCredentials(email);
    // Unknown emails still pay for a hash check, so response time doesn't reveal who has an account.
    const hash = found?.passwordHash ?? (await (this.#decoyHash ??= hashPassword('decoy')));
    const matches = await verifyPassword(password, hash);
    if (!found || !matches) throw new UnauthorizedError('Invalid email or password');
    return this.#startSession(found.user);
  }

  /** Loads the user from the database each time, so role changes apply to tokens already issued. */
  async authenticate(token: string): Promise<User> {
    const user = await this.#users.findById(this.#readUserId(token));
    if (!user) throw new UnauthorizedError('Invalid or expired token');
    return user;
  }

  #startSession(user: User): Session {
    const token = jwt.sign({}, this.#jwt.secret, {
      algorithm: 'HS256',
      subject: user.id,
      expiresIn: this.#jwt.ttlSeconds,
    });
    return { user, token };
  }

  #readUserId(token: string): string {
    try {
      const payload = jwt.verify(token, this.#jwt.secret, { algorithms: ['HS256'] });
      if (typeof payload === 'object' && payload.sub) return payload.sub;
    } catch (error) {
      if (!(error instanceof jwt.JsonWebTokenError)) throw error;
    }
    throw new UnauthorizedError('Invalid or expired token');
  }
}
