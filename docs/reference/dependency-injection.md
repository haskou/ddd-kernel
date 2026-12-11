# DependencyInjection

Dependency injection wrapper used by `Kernel`.

Most applications should configure DI through the kernel:

```ts
const kernel = new Kernel();

kernel.loadEnvironmentVariables();

await kernel.dependencyInjection({
  containerBuild: kernel.environment.NODE_ENV !== 'production',
});
```

Use `DependencyInjection` directly only when a test or custom runtime needs to
build the container without a full kernel instance.

```ts
import { DependencyInjection } from '@haskou/ddd-kernel/dependency-injection';

const di = DependencyInjection.configure({
  containerBuild: process.env.CONTAINER_BUILD === 'true',
  servicesYamlPath: 'config/container/services.yaml',
  sourceDirectory: 'src',
});

await di.compile();
```

## Options

| Option             | Required                                       | Purpose                                                                                                                                                                               |
| ------------------ | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `containerBuild`   | No                                             | Regenerate `services.yaml` from default-exported classes when `true`; load the existing YAML when `false`. If omitted through the kernel, `CONTAINER_BUILD=true` is used as fallback. |
| `servicesYamlPath` | Yes for direct `DependencyInjection.configure` | Path to the generated or committed container YAML file.                                                                                                                               |
| `sourceDirectory`  | Yes for direct `DependencyInjection.configure` | Source tree scanned when generating the container.                                                                                                                                    |
| `overrides`        | No                                             | Runtime or test replacements applied before container compilation.                                                                                                                    |

The generated container follows the project convention: one default-exported
class per file. Application classes should receive dependencies through their
constructor.

## Service Lookup

Use `getService()` when a service must exist:

```ts
const repository = kernel.di.getService(UserRepository);
```

Use `hasService()` when an adapter needs to check whether a token is registered
without resolving it. This does not call the underlying container `get()` method,
so missing services can be detected without catching a `ServiceNotFoundError`.

## Overrides

Use dependency overrides when the application wants a different implementation
for a contract in a specific runtime, such as replacing a Mongo repository with
an in-memory repository in tests.

Overrides are applied after `services.yaml` is loaded or generated and before
the container is compiled. That makes them win over the aliases generated from
abstract parents.

```ts
await kernel.dependencyInjection({
  overrides: [
    {
      token: UserRepository,
      useClass: InMemoryUserRepository,
    },
  ],
});
```

`token` is the contract or class consumers ask the container for. `useClass` is
the implementation that should be returned instead.

Tests can also provide an already built instance:

```ts
const users = new InMemoryUserRepository();

await kernel.dependencyInjection({
  overrides: [
    {
      token: UserRepository,
      useValue: users,
    },
  ],
});
```

Factories are useful when the replacement has local setup:

```ts
await kernel.dependencyInjection({
  overrides: [
    {
      token: UserRepository,
      useFactory: () => new InMemoryUserRepository(seedUsers),
    },
  ],
});
```

Prefer constructor injection in services, consumers, schedulers and routes. The
override belongs at application bootstrap or test setup, not inside the class
that needs the dependency.

## External Package Contracts

Container generation can encode constructor dependencies imported from
external packages as unresolved service references. For example, a dependency
imported from `@haskou/ddd-kernel/domain` can appear in generated container
metadata as if it were a local path under the application source tree.

Overrides also cover those unresolved references. If an argument reference ends
with the overridden token class name, the container aliases that reference to
the configured override implementation:

```ts
import { DomainEventPublisher } from '@haskou/ddd-kernel/domain';
import MessageBus from '@haskou/ddd-kernel/adapters/pubsub/amqp';

await kernel.dependencyInjection({
  overrides: [
    {
      token: DomainEventPublisher,
      useClass: MessageBus,
    },
  ],
});
```

This avoids local bridge contracts or hand-written aliases when applications
inject contracts exported by this package.

## Autowire Noise

Container generation ignores type-only default exports and other files that
look like TypeScript declarations but have no runtime default export. Those
files are skipped without warning so generated logs stay focused on actionable
container issues.

Warnings that remain during autowire should describe a concrete service,
dependency symbol or import that needs to be fixed.

## services.yaml Format

The container reads the format it generates. Each entry under `services` is
either an alias or a definition:

```yaml
services:
  application/users/UserByIdFinder:
    class: /application/users/UserByIdFinder
    arguments:
      - '@domain/users/UserRepository'
  application/base/AuditedService:
    class: /application/base/AuditedService
    arguments:
      - '@domain/Clock'
    abstract: true
  domain/Clock: '@infrastructure/SystemClock'
```

Supported definition options are `class`, `main` (named export), `arguments`,
`abstract`, `parent`, `public`, `shared`, `lazy` and `synthetic`. Arguments can
be service references (`'@id'`, or `'@?id'` to inject `null` when the service is
missing), environment variables (`'%env(NAME)%'`) and literal values. Any other
option, argument syntax or top-level section fails with an explicit error
instead of being ignored.

Service ids always use `/`, also on Windows, so a generated file works on every
platform. Files generated on Windows by older versions, with `\` in their ids,
still resolve by class name.

Generating the file (`containerBuild`) parses the source tree with the
application's `typescript` package and reads `compilerOptions.paths` and
`baseUrl`, including those inherited through `extends`, from the
`tsconfig.json` in the working directory. Loading an existing file at runtime
does not need `typescript`. The file is written only once the container
compiles, so a wiring error does not overwrite a working file.

When several classes implement the same type, the type is aliased to the class
that resolves the fewest imported types, the order `node-dependency-injection`
used. When several classes extend the same abstract class, the abstract class is
aliased to the one that resolves the most. Use an override to choose another
implementation explicitly.

Aliases are followed until they name a definition, so a type implemented by an
abstract class resolves to that class' implementation. Children receive the
constructor arguments of every abstract ancestor, not only of their parent.

## Instantiation

`compile()` validates the wiring of every non-lazy service without creating
it: missing references, references to abstract services, non-abstract parents
and reference cycles fail at startup. Instances are created the first time they
are requested and shared ones are cached. Earlier versions, based on
`node-dependency-injection`, instantiated every service during `compile()`, so a
constructor error now surfaces on first use, and a service that is never
requested is never constructed. Entities, value objects and other classes that
are not services are therefore no longer built by the container, although their
constructor references must still point to registered services.

Calling `compile()` again on a compiled container does nothing. It throws a
`FrozenServiceContainerError` when overrides would have to be registered.

Files generated by 4.0.12 or earlier drop the constructor arguments inherited
from abstract parents in load mode. Regenerate `services.yaml` with
`containerBuild` to fix it; the new file also works with older versions.
