import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ESM_REQUIRE_ERROR_CODES: readonly string[] = [
  'ERR_REQUIRE_ASYNC_MODULE',
  'ERR_REQUIRE_ESM',
];
const MODULE_NOT_FOUND_ERROR_CODES: readonly string[] = [
  'ERR_MODULE_NOT_FOUND',
  'MODULE_NOT_FOUND',
];

/**
 * Loads service modules with `require` semantics, so classes share the module
 * cache of the application, and falls back to `import()` for ES modules that
 * cannot be required: those with top-level `await`, or any ES module on Node
 * versions without `require(esm)`.
 */
export class ServiceModuleLoader {
  readonly #require: NodeJS.Require;

  private static hasErrorCode(
    error: unknown,
    codes: readonly string[],
  ): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      typeof error.code === 'string' &&
      codes.includes(error.code)
    );
  }

  public static isModuleNotFound(error: unknown): boolean {
    return ServiceModuleLoader.hasErrorCode(
      error,
      MODULE_NOT_FOUND_ERROR_CODES,
    );
  }

  constructor(baseDirectory: string) {
    this.#require = createRequire(
      path.join(path.resolve(baseDirectory), path.sep),
    );
  }

  public canResolve(specifier: string): boolean {
    try {
      this.#require.resolve(specifier);

      return true;
    } catch {
      return false;
    }
  }

  public async load(specifier: string): Promise<unknown> {
    try {
      return this.#require(specifier);
    } catch (error: unknown) {
      if (!ServiceModuleLoader.hasErrorCode(error, ESM_REQUIRE_ERROR_CODES)) {
        throw error;
      }

      return import(pathToFileURL(this.#require.resolve(specifier)).href);
    }
  }
}
