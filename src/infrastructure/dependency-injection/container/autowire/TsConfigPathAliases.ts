import path from 'node:path';

import type { PathAlias } from './PathAlias.js';
import type { ResolvedImport } from './ResolvedImport.js';
import type { TypeScriptCompiler } from './TypeScriptCompiler.js';

const WILDCARD = /\*/g;

/**
 * `compilerOptions.paths` of a tsconfig file, including those inherited
 * through `extends`, used to turn aliased imports such as `@/domain/User`
 * into source paths. Targets are resolved against `baseUrl` when it is set
 * and against the directory of the tsconfig file declaring `paths` otherwise.
 */
export class TsConfigPathAliases {
  private static toPathAliases(
    paths: Readonly<Record<string, readonly string[]>>,
  ): readonly PathAlias[] {
    return Object.entries(paths)
      .flatMap(([pattern, [target]]) =>
        target === undefined
          ? []
          : [
              {
                prefix: pattern.replace(WILDCARD, ''),
                target: target.replace(WILDCARD, ''),
              },
            ],
      )
      .filter((alias) => alias.prefix !== '')
      .sort((left, right) => right.prefix.length - left.prefix.length);
  }

  public static load(
    compiler: TypeScriptCompiler,
    tsConfigPath: string,
  ): TsConfigPathAliases {
    const tsConfigDirectory = path.dirname(tsConfigPath);
    const { options } = compiler.parseJsonConfigFileContent(
      // An unreadable file yields an empty config.
      compiler.readConfigFile(tsConfigPath, compiler.sys.readFile).config,
      compiler.sys,
      tsConfigDirectory,
    );
    const pathsDirectory =
      typeof options.pathsBasePath === 'string'
        ? options.pathsBasePath
        : tsConfigDirectory;

    return new TsConfigPathAliases(
      options.baseUrl ?? pathsDirectory,
      TsConfigPathAliases.toPathAliases(options.paths ?? {}),
    );
  }

  private constructor(
    private readonly directory: string,
    private readonly aliases: readonly PathAlias[],
  ) {}

  public resolve(specifier: string): ResolvedImport | undefined {
    const alias = this.aliases.find((pathAlias) =>
      specifier.startsWith(pathAlias.prefix),
    );

    return alias
      ? {
          directory: this.directory,
          specifier: `${alias.target}${specifier.slice(alias.prefix.length)}`,
        }
      : undefined;
  }
}
