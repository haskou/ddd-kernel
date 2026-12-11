import assert from 'node:assert/strict';
import test from 'node:test';

import {
  AbstractServiceError,
  CircularServiceReferenceError,
  FrozenServiceContainerError,
  InvalidServiceRequestError,
  NotAbstractParentServiceError,
  PrivateServiceError,
  ServiceContainer,
  ServiceNotFoundError,
  ServiceReference,
} from '../../../dist/infrastructure/dependency-injection/index.js';

class Clock {}

class Repository {
  constructor(clock) {
    this.clock = clock;
  }
}

class Finder {
  constructor(repository, clock) {
    this.repository = repository;
    this.clock = clock;
  }
}

test('resolves services with their references as shared instances', async () => {
  const container = new ServiceContainer();

  container.register('Clock', Clock);
  container
    .register('Repository', Repository)
    .addArgument(new ServiceReference('Clock'));
  container
    .register('Finder', Finder)
    .addArgument(new ServiceReference('Repository'))
    .addArgument(new ServiceReference('Clock'));
  await container.compile();

  const finder = container.get('Finder');

  assert.ok(finder instanceof Finder);
  assert.ok(finder.repository instanceof Repository);
  assert.equal(finder.repository.clock, finder.clock);
  assert.equal(container.get('Finder'), finder);
  assert.equal(container.get(Finder), finder);
});

test('reports registered definitions and aliases', () => {
  const container = new ServiceContainer();

  container.register('Clock', Clock);
  container.setAlias('Time', 'Clock');

  assert.equal(container.hasDefinition('Clock'), true);
  assert.equal(container.hasDefinition('Time'), false);
  assert.equal(container.hasAlias('Time'), true);
  assert.equal(container.hasAlias('Clock'), false);
});

test('creates a new instance on every request for non-shared services', async () => {
  const container = new ServiceContainer();

  container.register('Clock', Clock).shared = false;
  await container.compile();

  assert.notEqual(container.get('Clock'), container.get('Clock'));
});

test('instantiates non-lazy services on compile and lazy ones on demand', async () => {
  const created = [];
  const container = new ServiceContainer();

  container.register(
    'Eager',
    class Eager {
      constructor() {
        created.push('eager');
      }
    },
  );
  container.register(
    'Transient',
    class Transient {
      constructor() {
        created.push('transient');
      }
    },
  ).shared = false;
  container.register(
    'Lazy',
    class Lazy {
      constructor() {
        created.push('lazy');
      }
    },
  ).lazy = true;
  await container.compile();

  assert.deepEqual(created, ['eager', 'transient']);

  container.get('Eager');
  container.get('Lazy');
  container.get('Lazy');

  assert.deepEqual(created, ['eager', 'transient', 'lazy']);
});

test('rejects compiling when a constructor throws', async () => {
  const container = new ServiceContainer();

  container.register(
    'Broken',
    class Broken {
      constructor() {
        throw new Error('missing configuration');
      }
    },
  );

  await assert.rejects(container.compile(), /missing configuration/);
  assert.equal(container.frozen, false);
});

test('validates references of non-lazy services on compile', async () => {
  const missingReference = new ServiceContainer();

  missingReference
    .register('Repository', Repository)
    .addArgument(new ServiceReference('Clock'));

  await assert.rejects(missingReference.compile(), ServiceNotFoundError);

  const abstractReference = new ServiceContainer();

  abstractReference.register('Clock', Clock).abstract = true;
  abstractReference
    .register('Repository', Repository)
    .addArgument(new ServiceReference('Clock'));

  await assert.rejects(abstractReference.compile(), AbstractServiceError);

  const lazyService = new ServiceContainer();
  const lazyDefinition = lazyService
    .register('Repository', Repository)
    .addArgument(new ServiceReference('Clock'));

  lazyDefinition.lazy = true;

  await lazyService.compile();

  assert.throws(() => lazyService.get('Repository'), ServiceNotFoundError);
});

test('follows aliases to the service they finally name', async () => {
  const container = new ServiceContainer();

  container.register('SystemClock', Clock);
  container.register('Clock', Clock).abstract = true;
  container.setAlias('Clock', 'SystemClock');
  container.setAlias('Time', 'Clock');
  container
    .register('Repository', Repository)
    .addArgument(new ServiceReference('Time'));
  await container.compile();

  assert.ok(container.get('Time') instanceof Clock);
  assert.equal(container.get('Repository').clock, container.get('Clock'));
});

test('rejects alias cycles', async () => {
  const container = new ServiceContainer();

  container.setAlias('Clock', 'Time');
  container.setAlias('Time', 'Clock');
  container
    .register('Repository', Repository)
    .addArgument(new ServiceReference('Clock'));

  await assert.rejects(container.compile(), {
    message: /Clock -> Time -> Clock/,
    name: 'CircularServiceReferenceError',
  });
});

test('appends the arguments of every abstract ancestor', async () => {
  class AuditedFinder {
    constructor(clock) {
      this.clock = clock;
    }
  }

  const container = new ServiceContainer();

  container.register('Clock', Clock);
  container
    .register('BaseService', Repository)
    .addArgument(new ServiceReference('Clock'), true).abstract = true;

  const auditedService = container.register('AuditedService', Repository);

  auditedService.abstract = true;
  auditedService.parent = 'BaseService';
  container.register('AuditedFinder', AuditedFinder).parent = 'AuditedService';
  await container.compile();

  assert.equal(container.get('AuditedFinder').clock, container.get('Clock'));
});

test('rejects inheritance cycles', async () => {
  const container = new ServiceContainer();
  const first = container.register('First', Repository);
  const second = container.register('Second', Repository);

  first.abstract = true;
  first.parent = 'Second';
  second.abstract = true;
  second.parent = 'First';
  container.register('Child', Repository).parent = 'First';

  await assert.rejects(container.compile(), {
    message: /First -> Second -> First/,
    name: 'CircularServiceReferenceError',
  });
});

test('appends abstract parent arguments to child arguments', async () => {
  class AuditedFinder {
    constructor(repository, clock) {
      this.repository = repository;
      this.clock = clock;
    }
  }

  const container = new ServiceContainer();

  container.register('Clock', Clock);
  container.register('Repository', Repository).addArgument(null);
  const parent = container.register('Audited', AuditedFinder);

  parent.abstract = true;
  parent.addArgument(new ServiceReference('Clock'), true);
  container
    .register('AuditedFinder', AuditedFinder)
    .addArgument(new ServiceReference('Repository')).parent = 'Audited';
  await container.compile();

  const finder = container.get('AuditedFinder');

  assert.ok(finder.repository instanceof Repository);
  assert.ok(finder.clock instanceof Clock);
  assert.throws(() => container.get('Audited'), AbstractServiceError);
});

test('ignores parents that are not registered and rejects concrete parents', async () => {
  const container = new ServiceContainer();

  container.register('Orphan', Clock).parent = 'missing/Parent';
  await container.compile();

  assert.ok(container.get('Orphan') instanceof Clock);

  const concreteParentContainer = new ServiceContainer();

  concreteParentContainer.register('Parent', Clock);
  concreteParentContainer.register('Child', Clock).parent = 'Parent';

  await assert.rejects(
    concreteParentContainer.compile(),
    NotAbstractParentServiceError,
  );
});

test('resolves missing nullable references to null', async () => {
  const container = new ServiceContainer();

  container
    .register('Repository', Repository)
    .addArgument(new ServiceReference('Clock', true));
  await container.compile();

  assert.equal(container.get('Repository').clock, null);
});

test('resolves nullable references through aliases', async () => {
  const container = new ServiceContainer();

  container.register('SystemClock', Clock);
  container.setAlias('Clock', 'SystemClock');
  container
    .register('Repository', Repository)
    .addArgument(new ServiceReference('Clock', true));
  await container.compile();

  assert.equal(container.get('Repository').clock, container.get('SystemClock'));
});

test('injects private services but does not expose them', async () => {
  const container = new ServiceContainer();

  container.register('Clock', Clock).public = false;
  container
    .register('Repository', Repository)
    .addArgument(new ServiceReference('Clock'));
  await container.compile();

  assert.ok(container.get('Repository').clock instanceof Clock);
  assert.throws(() => container.get('Clock'), PrivateServiceError);
});

test('returns values set for synthetic services', async () => {
  const value = { configured: true };
  const container = new ServiceContainer();

  container.register('Configuration');
  container.set('Configuration', value);
  await container.compile();

  assert.equal(container.get('Configuration'), value);
  assert.equal(container.definitions.get('Configuration').synthetic, true);
});

test('reports circular references with their resolution path', async () => {
  const container = new ServiceContainer();

  container.register('A', Repository).addArgument(new ServiceReference('B'));
  container.register('B', Repository).addArgument(new ServiceReference('A'));

  await assert.rejects(container.compile(), (error) => {
    assert.ok(error instanceof CircularServiceReferenceError);
    assert.match(error.message, /A -> B -> A/);

    return true;
  });
});

test('rejects unknown services and invalid requests', async () => {
  const container = new ServiceContainer();

  await container.compile();

  assert.throws(() => container.get('Missing'), ServiceNotFoundError);
  assert.throws(() => container.get(Clock), ServiceNotFoundError);
  assert.throws(() => container.get(42), InvalidServiceRequestError);
});

test('rejects new definitions once compiled', async () => {
  const container = new ServiceContainer();

  await container.compile();
  await container.compile();

  assert.equal(container.frozen, true);
  assert.throws(
    () => container.register('Clock', Clock),
    FrozenServiceContainerError,
  );
});
