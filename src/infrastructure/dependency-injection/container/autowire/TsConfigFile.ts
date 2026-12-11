import type { TsConfigCompilerOptions } from './TsConfigCompilerOptions.js';

export interface TsConfigFile {
  readonly compilerOptions?: TsConfigCompilerOptions;
}
