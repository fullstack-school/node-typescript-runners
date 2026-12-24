import { loadEnvFile, readDatabaseUrl } from '../config.js';
import { createPool } from '../db/pool.js';
import { ROLES, type Role } from '../models.js';
import { UserRepository } from '../repositories/users.js';

const [email, role] = process.argv.slice(2);
if (!email || !ROLES.includes(role as Role)) {
  console.error(`Usage: npm run set-role -- <email> <${ROLES.join('|')}>`);
  process.exit(1);
}

loadEnvFile();
const pool = createPool(readDatabaseUrl());
try {
  const user = await new UserRepository(pool).setRole(email.trim().toLowerCase(), role as Role);
  if (user) {
    console.log(`${user.email} is now ${user.role}`);
  } else {
    console.error(`No user with email ${email}`);
    process.exitCode = 1;
  }
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
