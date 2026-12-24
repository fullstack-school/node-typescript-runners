import { make, type User } from './lib/user.ts';
const user: User = make(1);
console.log(user.id);
