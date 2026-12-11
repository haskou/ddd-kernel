import { KernelError } from '../../../../errors/KernelError.js';

export class TypeScriptCompilerNotFoundError extends KernelError {
  constructor() {
    super(
      `Building the container requires the "typescript" package. Install it as a development dependency.`,
    );
    this.name = 'TypeScriptCompilerNotFoundError';
  }
}
