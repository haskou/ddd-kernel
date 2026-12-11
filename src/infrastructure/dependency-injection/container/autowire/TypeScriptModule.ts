import type { TypeScriptCompiler } from './TypeScriptCompiler.js';

export type TypeScriptModule = {
  readonly default: TypeScriptCompiler;
};
