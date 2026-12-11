import type { TypeScriptCompiler } from './TypeScriptCompiler.js';

export type TypeScriptModule = TypeScriptCompiler & {
  readonly default?: TypeScriptCompiler;
};
