import { loadDatabaseUrl, loadEnvFile } from '../config.js';
import { createPool } from '../db/pool.js';
import { UserRepository } from '../repositories/user-repository.js';
import { ROLES } from '../types.js';

const [email, roleArg] = process.argv.slice(2);
const role = ROLES.find((r) => r === roleArg);
if (!email || !role) {
  console.error(`Usage: npm run set-role -- <email> <${ROLES.join('|')}>`);
  process.exit(1);
}

loadEnvFile();
const pool = createPool(loadDatabaseUrl());
try {
  const user = await new UserRepository(pool).setRole(email.toLowerCase(), role);
  if (user) {
    console.log(`${user.email} is now ${user.role}`);
  } else {
    console.error(`No user with email ${email}`);
    process.exitCode = 1;
  }
} finally {
  await pool.end();
}
