import jwt from 'jsonwebtoken';
import { UnauthorizedError } from '../errors.ts';
import type { UserRepository } from '../repositories/user-repository.ts';
import type { User } from '../types.ts';
import type { LoginInput, SignupInput } from '../validation.ts';
import { hashPassword, verifyPassword } from './password.ts';

export interface JwtSettings {
  jwtSecret: string;
  jwtExpiresInSeconds: number;
}

export interface Session {
  user: User;
  token: string;
}

export class AuthService {
  readonly #users: UserRepository;
  readonly #settings: JwtSettings;
  readonly #dummyHash = hashPassword('no account has this password');

  constructor(users: UserRepository, settings: JwtSettings) {
    this.#users = users;
    this.#settings = settings;
  }

  async signup(input: SignupInput): Promise<Session> {
    const passwordHash = await hashPassword(input.password);
    const user = await this.#users.create({ email: input.email, name: input.name, passwordHash });
    return { user, token: this.#issueToken(user) };
  }

  async login(input: LoginInput): Promise<Session> {
    const found = await this.#users.findCredentials(input.email);
    // Unknown emails still do a hash, so response time does not reveal who has an account.
    const matches = await verifyPassword(
      input.password,
      found?.passwordHash ?? (await this.#dummyHash),
    );
    if (!found || !matches) throw new UnauthorizedError('Incorrect email or password');
    return { user: found.user, token: this.#issueToken(found.user) };
  }

  /** Loads the user from the database, so role changes apply to existing tokens. */
  async authenticate(token: string): Promise<User> {
    const user = await this.#users.findById(this.#verifyToken(token));
    if (!user) throw new UnauthorizedError('Invalid or expired token');
    return user;
  }

  #issueToken(user: User): string {
    return jwt.sign({}, this.#settings.jwtSecret, {
      algorithm: 'HS256',
      subject: user.id,
      expiresIn: this.#settings.jwtExpiresInSeconds,
    });
  }

  #verifyToken(token: string): string {
    try {
      const payload = jwt.verify(token, this.#settings.jwtSecret, { algorithms: ['HS256'] });
      if (typeof payload === 'object' && payload.sub) return payload.sub;
    } catch (error) {
      if (!(error instanceof jwt.JsonWebTokenError)) throw error;
    }
    throw new UnauthorizedError('Invalid or expired token');
  }
}
