import { KernelError } from '../../../../errors/KernelError.js';

export class ServiceNotFoundError extends KernelError {
  constructor(serviceId: string) {
    super(`Service "${serviceId}" is not registered in the container.`);
    this.name = 'ServiceNotFoundError';
  }
}
