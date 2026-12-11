import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  DependencyInjection,
  InvalidServiceClassError,
  InvalidServicesFileError,
  ServicesFileNotFoundError,
  UnsupportedServiceArgumentError,
  UnsupportedServiceOptionError,
} from '../../../dist/infrastructure/dependency-injection/index.js';

async function createSourceDirectory() {
  const sourceDirectory = await mkdtemp(
    path.join(tmpdir(), 'ddd-kernel-yaml-'),
  );

  await writeFile(
    path.join(sourceDirectory, 'Clock.cjs'),
    'module.exports = class Clock {};\n',
  );
  await writeFile(
    path.join(sourceDirectory, 'Repository.cjs'),
    [
      'module.exports = class Repository {',
      '  constructor(clock, region, retries, missing) {',
      '    Object.assign(this, { clock, region, retries, missing });',
      '  }',
      '};',
      '',
    ].join('\n'),
  );
  await writeFile(
    path.join(sourceDirectory, 'Named.cjs'),
    'exports.Named = class Named {};\nexports.Other = class Other {};\n',
  );
  await writeFile(
    path.join(sourceDirectory, 'NotAClass.cjs'),
    'module.exports = { value: 1 };\n',
  );

  return sourceDirectory;
}

async function loadServices(sourceDirectory, lines) {
  const servicesYamlPath = path.join(sourceDirectory, 'services.yaml');

  await writeFile(servicesYamlPath, lines.join('\n'));

  const dependencyInjection = new DependencyInjection({
    containerBuild: false,
    servicesYamlPath,
    sourceDirectory,
  });

  await dependencyInjection.compile();

  return dependencyInjection;
}

test('loads references, literals and environment arguments', async () => {
  const sourceDirectory = await createSourceDirectory();

  process.env.DDD_KERNEL_TEST_REGION = 'eu-west-1';

  try {
    const dependencyInjection = await loadServices(sourceDirectory, [
      'services:',
      '  Clock:',
      '    class: /Clock.cjs',
      '  Repository:',
      '    class: /Repository.cjs',
      '    arguments:',
      "      - '@Clock'",
      "      - '%env(DDD_KERNEL_TEST_REGION)%'",
      '      - 3',
      "      - '@?Missing'",
      "  Time: '@Clock'",
      '',
    ]);
    const repository = dependencyInjection.getService('Repository');

    assert.equal(repository.clock, dependencyInjection.getService('Clock'));
    assert.equal(repository.region, 'eu-west-1');
    assert.equal(repository.retries, 3);
    assert.equal(repository.missing, null);
    assert.equal(
      dependencyInjection.getService('Time'),
      dependencyInjection.getService('Clock'),
    );
  } finally {
    delete process.env.DDD_KERNEL_TEST_REGION;
  }
});

test('picks the named export declared with main', async () => {
  const sourceDirectory = await createSourceDirectory();
  const dependencyInjection = await loadServices(sourceDirectory, [
    'services:',
    '  Other:',
    '    class: /Named.cjs',
    '    main: Other',
    '',
  ]);

  assert.equal(
    dependencyInjection.getService('Other').constructor.name,
    'Other',
  );
});

test('matches class names in ids written with backslashes', async () => {
  const sourceDirectory = await createSourceDirectory();
  const dependencyInjection = await loadServices(sourceDirectory, [
    'services:',
    '  infrastructure\\Clock:',
    '    class: /Clock.cjs',
    '',
  ]);
  const Clock = dependencyInjection.getService(
    'infrastructure\\Clock',
  ).constructor;

  assert.equal(dependencyInjection.hasService(Clock), true);
  assert.ok(dependencyInjection.getService(Clock) instanceof Clock);
});

test('treats an empty services file as an empty container', async () => {
  const sourceDirectory = await createSourceDirectory();
  const dependencyInjection = await loadServices(sourceDirectory, ['']);

  assert.equal(dependencyInjection.hasService('Clock'), false);
});

test('rejects unsupported service options', async () => {
  const sourceDirectory = await createSourceDirectory();

  await assert.rejects(
    loadServices(sourceDirectory, [
      'services:',
      '  Clock:',
      '    class: /Clock.cjs',
      '    calls: []',
      '',
    ]),
    UnsupportedServiceOptionError,
  );
});

test('rejects unsupported sections', async () => {
  const sourceDirectory = await createSourceDirectory();

  await assert.rejects(
    loadServices(sourceDirectory, ['parameters:', '  region: eu', '']),
    InvalidServicesFileError,
  );
});

for (const argument of [
  "'%region%'",
  "'!tagged handlers'",
  "'@tagged(handlers)'",
]) {
  test(`rejects unsupported argument ${argument}`, async () => {
    const sourceDirectory = await createSourceDirectory();

    await assert.rejects(
      loadServices(sourceDirectory, [
        'services:',
        '  Repository:',
        '    class: /Repository.cjs',
        '    arguments:',
        `      - ${argument}`,
        '',
      ]),
      UnsupportedServiceArgumentError,
    );
  });
}

test('rejects definitions without a class or with invalid arguments', async () => {
  const sourceDirectory = await createSourceDirectory();

  await assert.rejects(
    loadServices(sourceDirectory, [
      'services:',
      '  Clock:',
      '    lazy: true',
      '',
    ]),
    InvalidServicesFileError,
  );
  await assert.rejects(
    loadServices(sourceDirectory, [
      'services:',
      '  Clock:',
      '    class: /Clock.cjs',
      '    arguments: nope',
      '',
    ]),
    InvalidServicesFileError,
  );
  await assert.rejects(
    loadServices(sourceDirectory, ['services:', '  Clock: 42', '']),
    InvalidServicesFileError,
  );
});

test('rejects modules that do not export a class', async () => {
  const sourceDirectory = await createSourceDirectory();

  await assert.rejects(
    loadServices(sourceDirectory, [
      'services:',
      '  Value:',
      '    class: /NotAClass.cjs',
      '',
    ]),
    InvalidServiceClassError,
  );
});

test('rejects missing and malformed services files', async () => {
  const sourceDirectory = await createSourceDirectory();

  await assert.rejects(
    new DependencyInjection({
      containerBuild: false,
      servicesYamlPath: path.join(sourceDirectory, 'missing.yaml'),
      sourceDirectory,
    }).compile(),
    ServicesFileNotFoundError,
  );
  await assert.rejects(
    loadServices(sourceDirectory, ['services: [unclosed', '']),
    InvalidServicesFileError,
  );
});
