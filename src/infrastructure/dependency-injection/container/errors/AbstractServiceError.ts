import { KernelError } from '../../../../errors/KernelError.js';

export class AbstractServiceError extends KernelError {
  constructor(serviceId: string) {
    super(`Service "${serviceId}" is abstract and cannot be instantiated.`);
    this.name = 'AbstractServiceError';
  }
}
