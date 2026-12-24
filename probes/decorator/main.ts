function logged(value: () => string, _context: ClassMethodDecoratorContext) {
  return value;
}
class Service {
  @logged
  run() {
    return 'ran';
  }
}
console.log(new Service().run());
