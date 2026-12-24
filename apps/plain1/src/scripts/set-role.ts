import { loadEnvFile, readDatabaseUrl } from '../config.ts';
import { createPool } from '../db/pool.ts';
import { ROLES } from '../models.ts';
import { UserRepository } from '../repositories/users.ts';

const [email, roleArg] = process.argv.slice(2);
const role = ROLES.find((name) => name === roleArg);
if (!email || !role) {
  console.error(`Usage: npm run set-role -- <email> <${ROLES.join('|')}>`);
  process.exit(1);
}

loadEnvFile();
const pool = createPool(readDatabaseUrl(process.env));
try {
  if (await new UserRepository(pool).setRole(email.toLowerCase(), role)) {
    console.log(`${email} is now ${role}`);
  } else {
    console.error(`No user with email ${email}`);
    process.exitCode = 1;
  }
} finally {
  await pool.end();
}
