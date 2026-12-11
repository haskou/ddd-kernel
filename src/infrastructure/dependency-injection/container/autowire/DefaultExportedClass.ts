import type { ConstructorParameter } from './ConstructorParameter.js';

/**
 * Static shape of the class a source file exports by default.
 */
export interface DefaultExportedClass {
  readonly constructorParameters: readonly ConstructorParameter[];
  readonly implementedTypeNames: readonly string[];
  readonly imports: ReadonlyMap<string, string>;
  readonly isAbstract: boolean;
  readonly superClassName: string | undefined;
}
