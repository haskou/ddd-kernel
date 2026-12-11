import { KernelError } from '../../../../errors/KernelError.js';

export class ServicesFileNotFoundError extends KernelError {
  constructor(filePath: string) {
    super(`Services file "${filePath}" could not be read.`);
    this.name = 'ServicesFileNotFoundError';
  }
}
