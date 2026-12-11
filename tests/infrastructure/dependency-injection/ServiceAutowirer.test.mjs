import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  writeFile,
} from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { parse } from 'yaml';

import {
  DependencyInjection,
  ServiceNotFoundError,
} from '../../../dist/infrastructure/dependency-injection/index.js';

const sourceFiles = {
  'application/AuditedUserFinder.ts': [
    "import AuditedService from './base/AuditedService.ts';",
    '',
    'export default class AuditedUserFinder extends AuditedService {}',
  ],
  'application/UserFinder.ts': [
    "import type UserRepository from '@/domain/UserRepository';",
    "import type Clock from '../domain/Clock.ts';",
    "import type { External } from '@vendor/not-installed';",
    '',
    'export default class UserFinder {',
    '  repository: UserRepository;',
    '  clock: Clock;',
    "  constructor(repository: UserRepository, clock: Clock, external?: External, label = 'finder') {",
    '    this.repository = repository;',
    '    this.clock = clock;',
    '  }',
    '}',
  ],
  'application/base/AuditedService.ts': [
    "import type Clock from '@/domain/Clock';",
    '',
    'export default abstract class AuditedService {',
    '  clock: Clock;',
    '  constructor(clock: Clock) {',
    '    this.clock = clock;',
    '  }',
    '}',
  ],
  'application/LocalAuditor.ts': [
    "import * as path from 'node:path';",
    '',
    'class LocalBase {',
    '  readonly separator = path.sep;',
    '}',
    '',
    'export default class LocalAuditor extends LocalBase {}',
  ],
  'application/helpers.ts': ['export const helper = 1;'],
  'domain/Clock.ts': [
    'export default interface Clock {',
    '  now(): number;',
    '}',
  ],
  'domain/EventBus.ts': [
    'export default abstract class EventBus {',
    '  abstract publish(): void;',
    '}',
  ],
  'domain/UserRepository.ts': [
    'export default abstract class UserRepository {',
    '  abstract find(): string;',
    '}',
  ],
  'infrastructure/AnotherClock.ts': [
    "import type Clock from '../domain/Clock.ts';",
    '',
    'export default class AnotherClock implements Clock {',
    '  now(): number {',
    '    return 2;',
    '  }',
    '}',
  ],
  'infrastructure/NodeEventEmitter.ts': [
    "import * as events from 'node:events';",
    '',
    'export default class NodeEventEmitter extends events.EventEmitter {}',
  ],
  'infrastructure/InMemoryEventBus.ts': [
    "import EventBus from '../domain/EventBus.ts';",
    '',
    'export default class InMemoryEventBus implements EventBus {',
    '  publish(): void {}',
    '}',
  ],
  'infrastructure/InMemoryUserRepository.ts': [
    "import UserRepository from '../domain/UserRepository.ts';",
    '',
    'export default class InMemoryUserRepository extends UserRepository {',
    '  find(): string {',
    "    return 'user';",
    '  }',
    '}',
  ],
  'infrastructure/SystemClock.ts': [
    "import type Clock from '../domain/Clock.ts';",
    '',
    'export default class SystemClock implements Clock {',
    '  now(): number {',
    '    return 1;',
    '  }',
    '}',
  ],
  'types/globals.d.ts': ['export default class Declared {}'],
};

async function createProject(projectFiles = {}) {
  const projectDirectory = await mkdtemp(
    path.join(tmpdir(), 'ddd-kernel-autowire-'),
  );
  const sourceDirectory = path.join(projectDirectory, 'src');

  await writeFile(
    path.join(projectDirectory, 'tsconfig.json'),
    [
      '{',
      '  // Comments are allowed in tsconfig files.',
      '  "compilerOptions": { "baseUrl": "src", "paths": { "#unused/*": [], "@/*": ["*"] } }',
      '}',
    ].join('\n'),
  );

  for (const [file, lines] of Object.entries(sourceFiles)) {
    await mkdir(path.dirname(path.join(sourceDirectory, file)), {
      recursive: true,
    });
    await writeFile(path.join(sourceDirectory, file), `${lines.join('\n')}\n`);
  }

  for (const [file, lines] of Object.entries(projectFiles)) {
    await mkdir(path.dirname(path.join(projectDirectory, file)), {
      recursive: true,
    });
    await writeFile(path.join(projectDirectory, file), `${lines.join('\n')}\n`);
  }

  return { projectDirectory, sourceDirectory };
}

async function buildContainer(projectFiles = {}) {
  const { projectDirectory, sourceDirectory } =
    await createProject(projectFiles);
  const servicesYamlPath = path.join(
    projectDirectory,
    'config',
    'container',
    'services.yaml',
  );
  const previousDirectory = process.cwd();
  const previousWarn = console.warn;
  const warnings = [];
  const dependencyInjection = new DependencyInjection({
    containerBuild: true,
    servicesYamlPath,
    sourceDirectory,
  });

  process.chdir(projectDirectory);
  console.warn = (message) => warnings.push(String(message));

  try {
    await dependencyInjection.compile();
  } finally {
    console.warn = previousWarn;
    process.chdir(previousDirectory);
  }

  return {
    dependencyInjection,
    projectDirectory,
    servicesYamlPath,
    sourceDirectory,
    services: parse(await readFile(servicesYamlPath, 'utf8')).services,
    servicesYaml: await readFile(servicesYamlPath, 'utf8'),
    warnings,
  };
}

test('wires constructor dependencies through imports and tsconfig paths', async () => {
  const { dependencyInjection, services } = await buildContainer();
  const finder = dependencyInjection.getService('application/UserFinder');

  assert.deepEqual(services['application/UserFinder'], {
    arguments: ['@domain/UserRepository', '@domain/Clock'],
    class: '/application/UserFinder',
  });
  assert.equal(finder.repository.constructor.name, 'InMemoryUserRepository');
  assert.equal(finder.clock.constructor.name, 'AnotherClock');
});

test('writes inherited parent dependencies into concrete children', async () => {
  const { dependencyInjection, services } = await buildContainer();

  assert.equal(
    services['application/base/AuditedService'],
    '@application/AuditedUserFinder',
  );
  assert.deepEqual(services['application/AuditedUserFinder'], {
    arguments: ['@domain/Clock'],
    class: '/application/AuditedUserFinder',
    parent: 'application/base/AuditedService',
  });
  assert.equal(
    dependencyInjection.getService('application/AuditedUserFinder').clock
      .constructor.name,
    'AnotherClock',
  );
});

test('aliases implemented types and abstract parents to their implementations', async () => {
  const { dependencyInjection, services } = await buildContainer();

  assert.equal(services['domain/Clock'], '@infrastructure/AnotherClock');
  assert.equal(
    services['domain/UserRepository'],
    '@infrastructure/InMemoryUserRepository',
  );
  assert.equal(services['domain/EventBus'], '@infrastructure/InMemoryEventBus');
  assert.equal(
    dependencyInjection.getService('domain/UserRepository').constructor.name,
    'InMemoryUserRepository',
  );
  assert.equal(
    dependencyInjection.getService('domain/EventBus').constructor.name,
    'InMemoryEventBus',
  );
});

test('keeps abstract parent dependencies when services.yaml is loaded again', async () => {
  const { servicesYamlPath, sourceDirectory } = await buildContainer();
  const typeScriptResolution = registerHooks({
    resolve(specifier, context, nextResolve) {
      try {
        return nextResolve(specifier, context);
      } catch (error) {
        if (error.code !== 'MODULE_NOT_FOUND') {
          throw error;
        }

        return nextResolve(`${specifier}.ts`, context);
      }
    },
  });
  const dependencyInjection = new DependencyInjection({
    containerBuild: false,
    servicesYamlPath,
    sourceDirectory,
  });

  try {
    await dependencyInjection.compile();
  } finally {
    typeScriptResolution.deregister();
  }

  assert.equal(
    dependencyInjection.getService('application/AuditedUserFinder').clock
      .constructor.name,
    'AnotherClock',
  );
  assert.equal(
    dependencyInjection.getService('domain/UserRepository').constructor.name,
    'InMemoryUserRepository',
  );
  assert.equal(
    dependencyInjection.getService('domain/EventBus').constructor.name,
    'InMemoryEventBus',
  );
});

test('skips files without a default-exported class and declaration files', async () => {
  const { services } = await buildContainer();

  assert.deepEqual(Object.keys(services).sort(), [
    'application/AuditedUserFinder',
    'application/LocalAuditor',
    'application/UserFinder',
    'application/base/AuditedService',
    'domain/Clock',
    'domain/EventBus',
    'domain/UserRepository',
    'infrastructure/AnotherClock',
    'infrastructure/InMemoryEventBus',
    'infrastructure/InMemoryUserRepository',
    'infrastructure/NodeEventEmitter',
    'infrastructure/SystemClock',
  ]);
});

test('ignores parent classes that are not imported', async () => {
  const { dependencyInjection, services } = await buildContainer();

  assert.deepEqual(services['application/LocalAuditor'], {
    arguments: [],
    class: '/application/LocalAuditor',
  });
  assert.equal(
    dependencyInjection.getService('application/LocalAuditor').separator,
    path.sep,
  );
});

test('ignores parent classes referenced through a namespace', async () => {
  const { services } = await buildContainer();

  assert.deepEqual(services['infrastructure/NodeEventEmitter'], {
    arguments: [],
    class: '/infrastructure/NodeEventEmitter',
  });
});

test('references dependencies imported from outside the source directory by their absolute path', async () => {
  const { projectDirectory, sourceDirectory } = await createProject();
  const servicesYamlPath = path.join(projectDirectory, 'services.yaml');

  await mkdir(path.join(projectDirectory, 'shared'));
  await writeFile(
    path.join(projectDirectory, 'shared', 'Logger.ts'),
    'export default class Logger {}\n',
  );
  await writeFile(
    path.join(sourceDirectory, 'application', 'LoggedFinder.ts'),
    [
      "import type Logger from '../../shared/Logger.ts';",
      '',
      'export default class LoggedFinder {',
      '  logger: Logger;',
      '  constructor(logger: Logger) {',
      '    this.logger = logger;',
      '  }',
      '}',
      '',
    ].join('\n'),
  );

  const previousDirectory = process.cwd();

  process.chdir(projectDirectory);

  try {
    const loggerId = path
      .join(await realpath(projectDirectory), 'shared', 'Logger')
      .replace(/[\\/]+/g, '/')
      .replace(/^\/+/, '');

    await assert.rejects(
      new DependencyInjection({
        containerBuild: true,
        servicesYamlPath,
        sourceDirectory,
      }).compile(),
      (error) =>
        error instanceof ServiceNotFoundError &&
        error.message.includes(`"${loggerId}"`),
    );
  } finally {
    process.chdir(previousDirectory);
  }

  assert.equal(existsSync(servicesYamlPath), false);
});

test('picks ambiguous aliases in the order node-dependency-injection did', async () => {
  const { services } = await buildContainer({
    'src/application/AAuditedFinder.ts': [
      "import AuditedService from './base/AuditedService.ts';",
      "import type Clock from '../domain/Clock.ts';",
      "import type UserRepository from '../domain/UserRepository.ts';",
      '',
      'export default class AAuditedFinder extends AuditedService {',
      '  repository: UserRepository;',
      '  constructor(repository: UserRepository, clock: Clock) {',
      '    super(clock);',
      '    this.repository = repository;',
      '  }',
      '}',
    ],
    'src/infrastructure/ACachedClock.ts': [
      "import type Clock from '../domain/Clock.ts';",
      "import type UserRepository from '../domain/UserRepository.ts';",
      '',
      'export default class ACachedClock implements Clock {',
      '  repository: UserRepository;',
      '  constructor(repository: UserRepository) {',
      '    this.repository = repository;',
      '  }',
      '  now(): number {',
      '    return 3;',
      '  }',
      '}',
    ],
  });

  assert.equal(services['domain/Clock'], '@infrastructure/AnotherClock');
  assert.equal(
    services['application/base/AuditedService'],
    '@application/AAuditedFinder',
  );
});

test('reads path aliases inherited through tsconfig extends', async () => {
  const { services } = await buildContainer({
    'config/tsconfig.base.json': [
      '{ "compilerOptions": { "paths": { "@/*": ["../src/*"] } } }',
    ],
    'tsconfig.json': ['{ "extends": "./config/tsconfig.base.json" }'],
  });

  assert.deepEqual(services['application/UserFinder'].arguments, [
    '@domain/UserRepository',
    '@domain/Clock',
  ]);
});

test('warns about constructor dependencies it cannot resolve', async () => {
  const { warnings } = await buildContainer();

  assert.deepEqual(warnings, [
    'Autowire: could not resolve dependency "External" for service UserFinder. Ensure the import exists and points to a valid file.',
  ]);
});

test('writes a stable services.yaml', async () => {
  const first = await buildContainer();
  const second = await buildContainer();

  assert.equal(first.servicesYaml, second.servicesYaml);
  assert.match(
    first.servicesYaml,
    /\n {2}application\/AuditedUserFinder:\n {4}class: \/application\/AuditedUserFinder\n {4}arguments:\n {6}- '@domain\/Clock'\n/,
  );
});
