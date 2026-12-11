import { KernelError } from '../../../../errors/KernelError.js';

export class InvalidServiceClassError extends KernelError {
  constructor(classPath: string) {
    super(`Service class "${classPath}" does not export a class.`);
    this.name = 'InvalidServiceClassError';
  }
}
