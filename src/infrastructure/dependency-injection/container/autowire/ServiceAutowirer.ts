import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';

import type { ServiceConstructor } from '../ServiceConstructor.js';
import type { ServiceContainer } from '../ServiceContainer.js';
import type { DefaultExportedClass } from './DefaultExportedClass.js';

import { ServiceDefinition } from '../ServiceDefinition.js';
import { ServiceModuleLoader } from '../ServiceModuleLoader.js';
import { ServiceReference } from '../ServiceReference.js';
import { DefaultExportedClassParser } from './DefaultExportedClassParser.js';
import { ImportedServiceIdResolver } from './ImportedServiceIdResolver.js';
import { TsConfigPathAliases } from './TsConfigPathAliases.js';
import { TypeScriptCompilerLoader } from './TypeScriptCompilerLoader.js';
import { TypeScriptSourceFiles } from './TypeScriptSourceFiles.js';

const TSCONFIG_FILE = 'tsconfig.json';

/**
 * Registers every default-exported class of a source tree as a service.
 *
 * Constructor parameters typed with an imported class become references to
 * that class' service, an imported parent class becomes the definition parent
 * and the first class implementing an imported type is aliased to it.
 */
export class ServiceAutowirer {
  constructor(
    private readonly container: ServiceContainer,
    private readonly sourceDirectory: string,
    private readonly tsConfigPath = path.join(process.cwd(), TSCONFIG_FILE),
  ) {}

  private createDefinition(
    filePath: string,
    serviceClass: ServiceConstructor,
    exportedClass: DefaultExportedClass,
    idResolver: ImportedServiceIdResolver,
  ): ServiceDefinition {
    const fileDirectory = path.dirname(filePath);
    const definition = new ServiceDefinition(serviceClass);

    definition.abstract = exportedClass.isAbstract;
    definition.parent = exportedClass.superClassName
      ? (idResolver.resolve(
          exportedClass.superClassName,
          exportedClass.imports,
          fileDirectory,
        ) ?? null)
      : null;

    for (const { typeName } of exportedClass.constructorParameters) {
      if (!typeName) {
        continue;
      }

      const dependencyId = idResolver.resolve(
        typeName,
        exportedClass.imports,
        fileDirectory,
      );

      if (!dependencyId) {
        this.container.logger.warn(
          `Autowire: could not resolve dependency "${typeName}" for service ${serviceClass.name}. Ensure the import exists and points to a valid file.`,
        );
        continue;
      }

      definition.addArgument(
        new ServiceReference(dependencyId),
        definition.abstract,
      );
    }

    return definition;
  }

  private getDefaultExport(
    exportedModule: unknown,
  ): ServiceConstructor | undefined {
    const defaultExport = this.readDefault(exportedModule);
    const serviceClass = this.readDefault(defaultExport) ?? defaultExport;

    return typeof serviceClass === 'function'
      ? (serviceClass as ServiceConstructor)
      : undefined;
  }

  private async getRealTsConfigPath(): Promise<string> {
    try {
      return await realpath(this.tsConfigPath);
    } catch {
      return this.tsConfigPath;
    }
  }

  private readDefault(value: unknown): unknown {
    return (typeof value === 'object' || typeof value === 'function') &&
      value !== null &&
      'default' in value
      ? value.default
      : undefined;
  }

  private register(
    filePath: string,
    serviceClass: ServiceConstructor,
    exportedClass: DefaultExportedClass,
    idResolver: ImportedServiceIdResolver,
  ): void {
    const serviceId = idResolver.resolveFile(filePath);

    this.container.setDefinition(
      serviceId,
      this.createDefinition(filePath, serviceClass, exportedClass, idResolver),
    );

    for (const typeName of exportedClass.implementedTypeNames) {
      const aliasId = idResolver.resolve(
        typeName,
        exportedClass.imports,
        path.dirname(filePath),
      );

      if (aliasId && !this.container.hasAlias(aliasId)) {
        this.container.setAlias(aliasId, serviceId);
      }
    }
  }

  public async process(): Promise<void> {
    const compiler = await new TypeScriptCompilerLoader().load();
    const sourceDirectory = await realpath(this.sourceDirectory);
    const classParser = new DefaultExportedClassParser(compiler);
    const idResolver = new ImportedServiceIdResolver(
      sourceDirectory,
      TsConfigPathAliases.load(compiler, await this.getRealTsConfigPath()),
    );
    const moduleLoader = new ServiceModuleLoader(sourceDirectory);

    for (const filePath of await new TypeScriptSourceFiles(
      sourceDirectory,
    ).list()) {
      const exportedClass = classParser.parse(
        filePath,
        await readFile(filePath, 'utf8'),
      );

      if (!exportedClass) {
        continue;
      }

      const serviceClass = this.getDefaultExport(
        await moduleLoader.load(filePath),
      );

      if (serviceClass) {
        this.register(filePath, serviceClass, exportedClass, idResolver);
      }
    }
  }
}
