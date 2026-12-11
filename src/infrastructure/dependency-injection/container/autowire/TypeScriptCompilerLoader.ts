import type { TypeScriptCompiler } from './TypeScriptCompiler.js';
import type { TypeScriptModule } from './TypeScriptModule.js';

import { TypeScriptCompilerNotFoundError } from '../errors/TypeScriptCompilerNotFoundError.js';
import { ServiceModuleLoader } from '../ServiceModuleLoader.js';

const TYPESCRIPT_PACKAGE = 'typescript';

/**
 * Loads the application's `typescript` package on demand. It is only needed
 * to build the container, never to run an application from `services.yaml`.
 *
 * The package is required from the application's source directory first, so
 * the application's own compiler is used and sandboxes without dynamic
 * `import()`, such as Jest, keep working. It is imported from the kernel's
 * location otherwise.
 */
export class TypeScriptCompilerLoader {
  constructor(private readonly moduleLoader: ServiceModuleLoader) {}

  private async importCompiler(): Promise<TypeScriptCompiler> {
    try {
      const compilerModule = (await import(
        TYPESCRIPT_PACKAGE
      )) as TypeScriptModule;

      return compilerModule.default;
    } catch (error: unknown) {
      if (ServiceModuleLoader.isModuleNotFound(error)) {
        throw new TypeScriptCompilerNotFoundError();
      }

      throw error;
    }
  }

  public async load(): Promise<TypeScriptCompiler> {
    if (!this.moduleLoader.canResolve(TYPESCRIPT_PACKAGE)) {
      return this.importCompiler();
    }

    return (await this.moduleLoader.load(
      TYPESCRIPT_PACKAGE,
    )) as TypeScriptCompiler;
  }
}
