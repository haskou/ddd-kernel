import { KernelError } from '../../../../errors/KernelError.js';

export class InvalidServicesFileError extends KernelError {
  constructor(filePath: string, reason: string) {
    super(`Services file "${filePath}" is not valid: ${reason}`);
    this.name = 'InvalidServicesFileError';
  }
}
