// Usage: npm run set-role -- <email> <admin|member>
// Sign-up always creates members; this is how an operator makes an admin.
import { loadEnvFile, readDatabaseUrl } from '../src/config.ts';
import { createPool } from '../src/db/pool.ts';
import { ROLES } from '../src/models.ts';
import { UserRepository } from '../src/repositories/user-repository.ts';

const [email, roleArg] = process.argv.slice(2);
const role = ROLES.find((candidate) => candidate === roleArg);

if (!email || !role) {
  console.error('Usage: npm run set-role -- <email> <admin|member>');
  process.exitCode = 1;
} else {
  loadEnvFile();
  const pool = createPool(readDatabaseUrl(process.env));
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
}
