import type { TypeScriptCompiler } from './TypeScriptCompiler.js';
import type { TypeScriptModule } from './TypeScriptModule.js';

import { TypeScriptCompilerNotFoundError } from '../errors/TypeScriptCompilerNotFoundError.js';

const TYPESCRIPT_PACKAGE = 'typescript';

/**
 * Loads the application's `typescript` package on demand. It is only needed
 * to build the container, never to run an application from `services.yaml`.
 */
export class TypeScriptCompilerLoader {
  public async load(): Promise<TypeScriptCompiler> {
    try {
      const compilerModule = (await import(
        TYPESCRIPT_PACKAGE
      )) as TypeScriptModule;

      return compilerModule.default;
    } catch {
      throw new TypeScriptCompilerNotFoundError();
    }
  }
}
