import path from 'node:path';

import type { TsConfigPathAliases } from './TsConfigPathAliases.js';

import { ServiceId } from '../ServiceId.js';

const SCOPED_PACKAGE_PREFIX = '@';

/**
 * Resolves a type name used in a source file to the service id of the file
 * it is imported from.
 */
export class ImportedServiceIdResolver {
  constructor(
    private readonly sourceDirectory: string,
    private readonly pathAliases: TsConfigPathAliases,
  ) {}

  public resolve(
    typeName: string,
    imports: ReadonlyMap<string, string>,
    fileDirectory: string,
  ): string | undefined {
    const specifier = imports.get(typeName);

    if (specifier === undefined) {
      return undefined;
    }

    const aliasedImport = this.pathAliases.resolve(specifier);

    if (!aliasedImport && specifier.startsWith(SCOPED_PACKAGE_PREFIX)) {
      return undefined;
    }

    const { directory, specifier: relativeSpecifier } = aliasedImport ?? {
      directory: fileDirectory,
      specifier,
    };

    return ServiceId.fromFile(
      path.join(directory, relativeSpecifier),
      this.sourceDirectory,
    );
  }

  public resolveFile(filePath: string): string {
    return ServiceId.fromFile(filePath, this.sourceDirectory);
  }
}
