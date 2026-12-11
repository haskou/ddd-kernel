import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ESM_REQUIRE_ERROR_CODE = 'ERR_REQUIRE_ESM';
const MODULE_NOT_FOUND_ERROR_CODE = 'MODULE_NOT_FOUND';

/**
 * Loads service modules with `require` semantics, so classes share the module
 * cache of the application, and falls back to `import()` for ES modules that
 * cannot be required.
 */
export class ServiceModuleLoader {
  readonly #require: NodeJS.Require;

  private static hasErrorCode(error: unknown, code: string): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === code
    );
  }

  public static isModuleNotFound(error: unknown): boolean {
    return ServiceModuleLoader.hasErrorCode(error, MODULE_NOT_FOUND_ERROR_CODE);
  }

  constructor(baseDirectory: string) {
    this.#require = createRequire(
      path.join(path.resolve(baseDirectory), path.sep),
    );
  }

  public async load(specifier: string): Promise<unknown> {
    try {
      return this.#require(specifier);
    } catch (error: unknown) {
      if (!ServiceModuleLoader.hasErrorCode(error, ESM_REQUIRE_ERROR_CODE)) {
        throw error;
      }

      return import(pathToFileURL(this.#require.resolve(specifier)).href);
    }
  }
}
