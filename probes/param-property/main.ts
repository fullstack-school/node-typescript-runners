class Repository {
  constructor(readonly table: string) {}
}
console.log(new Repository('tasks').table);
