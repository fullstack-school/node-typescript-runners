import { errors as joseErrors, jwtVerify, SignJWT } from 'jose';
import { UnauthorizedError } from '../errors.ts';
import type { User } from '../models.ts';
import type { UserRepository } from '../repositories/user-repository.ts';
import { hashPassword, verifyPassword } from './passwords.ts';

const ALGORITHM = 'HS256';

export interface AuthOptions {
  jwtSecret: string;
  jwtTtlSeconds: number;
}

export interface Session {
  user: User;
  token: string;
}

export class AuthService {
  readonly #users: UserRepository;
  readonly #secret: Uint8Array;
  readonly #ttlSeconds: number;
  #decoyHash: Promise<string> | undefined;

  constructor(users: UserRepository, options: AuthOptions) {
    this.#users = users;
    this.#secret = new TextEncoder().encode(options.jwtSecret);
    this.#ttlSeconds = options.jwtTtlSeconds;
  }

  async signUp(email: string, password: string): Promise<Session> {
    const user = await this.#users.create(email, await hashPassword(password));
    return { user, token: await this.#issueToken(user) };
  }

  async logIn(email: string, password: string): Promise<Session> {
    const found = await this.#users.findCredentials(email);
    // Hash even when the email is unknown, so response time doesn't reveal which emails exist.
    const hash = found?.passwordHash ?? (await (this.#decoyHash ??= hashPassword('decoy')));
    const matches = await verifyPassword(password, hash);
    if (!found || !matches) throw new UnauthorizedError('Invalid email or password');
    return { user: found.user, token: await this.#issueToken(found.user) };
  }

  /**
   * Resolves a token to its user. The user is re-read on every request, so role
   * changes and account removal take effect without waiting for the token to expire.
   */
  async authenticate(token: string): Promise<User> {
    const user = await this.#users.findById(await this.#verifyToken(token));
    if (!user) throw new UnauthorizedError('Invalid or expired token');
    return user;
  }

  #issueToken(user: User): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT()
      .setProtectedHeader({ alg: ALGORITHM })
      .setSubject(user.id)
      .setIssuedAt(now)
      .setExpirationTime(now + this.#ttlSeconds)
      .sign(this.#secret);
  }

  async #verifyToken(token: string): Promise<string> {
    try {
      const { payload } = await jwtVerify(token, this.#secret, {
        algorithms: [ALGORITHM],
        requiredClaims: ['sub', 'exp'],
      });
      return payload.sub!;
    } catch (err) {
      if (err instanceof joseErrors.JOSEError) {
        throw new UnauthorizedError('Invalid or expired token');
      }
      throw err;
    }
  }
}
