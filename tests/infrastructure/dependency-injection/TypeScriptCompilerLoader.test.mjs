import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

import { DependencyInjection } from '../../../dist/infrastructure/dependency-injection/index.js';

const dependencyInjectionUrl = pathToFileURL(
  path.resolve('dist/infrastructure/dependency-injection/index.js'),
).href;

function runWithoutTypeScript(scriptPath, cwd, errorCode) {
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      ['--import', './hide-typescript.mjs', scriptPath],
      { cwd, env: { ...process.env, HIDDEN_TYPESCRIPT_ERROR_CODE: errorCode } },
    );
    let output = '';

    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.on('close', (code) => resolve({ code, output }));
  });
}

test('builds the container only when typescript is installed', async () => {
  const projectDirectory = await mkdtemp(
    path.join(tmpdir(), 'ddd-kernel-no-typescript-'),
  );

  await writeFile(
    path.join(projectDirectory, 'hide-typescript.mjs'),
    [
      "import { registerHooks } from 'node:module';",
      '',
      'registerHooks({',
      '  resolve(specifier, context, nextResolve) {',
      "    if (specifier === 'typescript') {",
      "      throw Object.assign(new Error('typescript is not installed'), {",
      '        code: process.env.HIDDEN_TYPESCRIPT_ERROR_CODE,',
      '      });',
      '    }',
      '',
      '    return nextResolve(specifier, context);',
      '  },',
      '});',
      '',
    ].join('\n'),
  );
  await writeFile(
    path.join(projectDirectory, 'Clock.cjs'),
    'module.exports = class Clock {};\n',
  );
  await writeFile(
    path.join(projectDirectory, 'services.yaml'),
    'services:\n  Clock:\n    class: /Clock.cjs\n',
  );
  await writeFile(
    path.join(projectDirectory, 'check.mjs'),
    [
      "import { fileURLToPath } from 'node:url';",
      `import { DependencyInjection, TypeScriptCompilerNotFoundError } from ${JSON.stringify(dependencyInjectionUrl)};`,
      '',
      "const sourceDirectory = fileURLToPath(new URL('.', import.meta.url));",
      'const runtime = new DependencyInjection({',
      '  containerBuild: false,',
      "  servicesYamlPath: fileURLToPath(new URL('services.yaml', import.meta.url)),",
      '  sourceDirectory,',
      '});',
      '',
      'await runtime.compile();',
      "console.log(`loaded:${runtime.getService('Clock').constructor.name}`);",
      '',
      'try {',
      '  await new DependencyInjection({',
      '    containerBuild: true,',
      "    servicesYamlPath: fileURLToPath(new URL('built.yaml', import.meta.url)),",
      '    sourceDirectory,',
      '  }).compile();',
      '} catch (error) {',
      '  console.log(`build:${error instanceof TypeScriptCompilerNotFoundError}:${error.message}`);',
      '}',
      '',
    ].join('\n'),
  );

  const missing = await runWithoutTypeScript(
    'check.mjs',
    projectDirectory,
    'ERR_MODULE_NOT_FOUND',
  );
  const broken = await runWithoutTypeScript(
    'check.mjs',
    projectDirectory,
    'ERR_TYPESCRIPT_BROKEN',
  );

  assert.equal(missing.code, 0, missing.output);
  assert.match(missing.output, /^loaded:Clock$/m);
  assert.match(
    missing.output,
    /^build:true:Building the container requires the "typescript" package\./m,
  );
  assert.equal(broken.code, 0, broken.output);
  assert.match(broken.output, /^build:false:typescript is not installed$/m);
});

test('uses the typescript package installed next to the application', async () => {
  const projectDirectory = await mkdtemp(
    path.join(tmpdir(), 'ddd-kernel-local-typescript-'),
  );
  const sourceDirectory = path.join(projectDirectory, 'src');

  await mkdir(path.join(projectDirectory, 'node_modules'), { recursive: true });
  await mkdir(sourceDirectory);
  await symlink(
    path.resolve('node_modules/typescript'),
    path.join(projectDirectory, 'node_modules', 'typescript'),
    'junction',
  );
  await writeFile(
    path.join(sourceDirectory, 'Clock.ts'),
    'export default class Clock {}\n',
  );

  const dependencyInjection = new DependencyInjection({
    containerBuild: true,
    servicesYamlPath: path.join(projectDirectory, 'services.yaml'),
    sourceDirectory,
  });

  const previousDirectory = process.cwd();

  // No tsconfig.json in the working directory: no path aliases.
  process.chdir(projectDirectory);

  try {
    await dependencyInjection.compile();
  } finally {
    process.chdir(previousDirectory);
  }

  assert.equal(
    dependencyInjection.getService('Clock').constructor.name,
    'Clock',
  );
});
