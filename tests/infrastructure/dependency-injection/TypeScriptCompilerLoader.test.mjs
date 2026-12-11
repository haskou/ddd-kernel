import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const dependencyInjectionUrl = pathToFileURL(
  path.resolve('dist/infrastructure/dependency-injection/index.js'),
).href;

function runWithoutTypeScript(scriptPath, cwd) {
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      ['--import', './hide-typescript.mjs', scriptPath],
      { cwd, env: process.env },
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
      "        code: 'ERR_MODULE_NOT_FOUND',",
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

  const { code, output } = await runWithoutTypeScript(
    'check.mjs',
    projectDirectory,
  );

  assert.equal(code, 0, output);
  assert.match(output, /^loaded:Clock$/m);
  assert.match(
    output,
    /^build:true:Building the container requires the "typescript" package\./m,
  );
});
