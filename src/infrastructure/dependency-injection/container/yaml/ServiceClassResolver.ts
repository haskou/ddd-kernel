import path from 'node:path';

import type { ServiceConstructor } from '../ServiceConstructor.js';

import { InvalidServiceClassError } from '../errors/InvalidServiceClassError.js';
import { ServiceModuleLoader } from '../ServiceModuleLoader.js';

const ROOTED_SINGLE_SEGMENT = /^\/[^/]+$/;
const ROOTED_DRIVE_LETTER = /^\/(?=[A-Za-z]:\/)/;
const DEFAULT_EXPORT = 'default';

/**
 * Resolves the `class` entry of a service definition to its constructor.
 *
 * The path is resolved against the source directory first. When nothing is
 * found there it is loaded as written, which covers absolute paths and package
 * names. The constructor is the requested named export, the default export or
 * the export named after the file, in that order.
 *
 * Classes outside the source directory are written with their absolute path,
 * so a Windows path such as `/C:/shared/Clock` is loaded as `C:/shared/Clock`.
 */
export class ServiceClassResolver {
  readonly #moduleLoader: ServiceModuleLoader;

  private static normalize(classPath: string): string {
    if (ROOTED_SINGLE_SEGMENT.test(classPath)) {
      return classPath.slice(1);
    }

    return classPath.replace(ROOTED_DRIVE_LETTER, '');
  }

  constructor(private readonly sourceDirectory: string) {
    this.#moduleLoader = new ServiceModuleLoader(sourceDirectory);
  }

  private async loadModule(classPath: string): Promise<unknown> {
    try {
      return await this.#moduleLoader.load(
        path.join(this.sourceDirectory, classPath),
      );
    } catch (error: unknown) {
      if (!ServiceModuleLoader.isModuleNotFound(error)) {
        throw error;
      }

      return this.#moduleLoader.load(classPath);
    }
  }

  private pickExport(
    exportedModule: unknown,
    classPath: string,
    exportName: string | undefined,
  ): unknown {
    if (typeof exportedModule !== 'object' || exportedModule === null) {
      return exportedModule;
    }

    const exports = exportedModule as Record<string, unknown>;

    return (
      (exportName ? exports[exportName] : undefined) ??
      exports[DEFAULT_EXPORT] ??
      exports[path.basename(classPath)] ??
      exportedModule
    );
  }

  public async resolve(
    classPath: string,
    exportName?: string,
  ): Promise<ServiceConstructor> {
    const normalizedClassPath = ServiceClassResolver.normalize(classPath);
    const exportedModule = await this.loadModule(normalizedClassPath);
    const serviceClass = this.pickExport(
      exportedModule,
      normalizedClassPath,
      exportName,
    );

    if (typeof serviceClass !== 'function') {
      throw new InvalidServiceClassError(classPath);
    }

    return serviceClass as ServiceConstructor;
  }
}
