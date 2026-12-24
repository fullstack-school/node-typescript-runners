import { loadEnvFile, requireDatabaseUrl } from '../config/config.ts';
import { createPool } from '../db/pool.ts';
import { ROLES, UserRepository } from '../repositories/userRepository.ts';

const [email, roleArg] = process.argv.slice(2);
const role = ROLES.find((r) => r === roleArg);
if (!email || !role) {
  console.error(`Usage: npm run set-role -- <email> <${ROLES.join('|')}>`);
  process.exit(1);
}

loadEnvFile();
const pool = createPool(requireDatabaseUrl(process.env));
try {
  const user = await new UserRepository(pool).setRole(email.trim().toLowerCase(), role);
  if (!user) throw new Error(`No user with email ${email}`);
  console.log(`${user.email} is now ${user.role}`);
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
