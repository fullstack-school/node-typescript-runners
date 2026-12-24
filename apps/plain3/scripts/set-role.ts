// Signup always creates members, so this is how an admin is made:
//   npm run set-role -- someone@example.com admin
import { loadEnvFile, readDatabaseUrl } from '../src/config.ts';
import { createPool } from '../src/db/pool.ts';
import { UserRepository } from '../src/repositories/user-repository.ts';
import { ROLES } from '../src/types.ts';

const [email, roleArg] = process.argv.slice(2);
const role = ROLES.find((r) => r === roleArg);
if (!email || !role) {
  console.error(`Usage: npm run set-role -- <email> <${ROLES.join('|')}>`);
  process.exit(1);
}

loadEnvFile();
const pool = createPool(readDatabaseUrl());
try {
  const user = await new UserRepository(pool).setRole(email.trim().toLowerCase(), role);
  if (user) {
    console.log(`${user.email} is now ${user.role}`);
  } else {
    console.error(`No user with email ${email}`);
    process.exitCode = 1;
  }
} finally {
  await pool.end();
}
