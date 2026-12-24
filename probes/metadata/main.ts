import 'reflect-metadata';

const Injectable = (): ClassDecorator => () => {};

class Database {}

@Injectable()
class TaskService {
  constructor(readonly database: Database) {}
}
// What a dependency-injection container reads to know what to pass in.
console.log(Reflect.getMetadata('design:paramtypes', TaskService));
