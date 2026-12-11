import { KernelError } from '../../../../errors/KernelError.js';

export class PrivateServiceError extends KernelError {
  constructor(serviceId: string) {
    super(
      `Service "${serviceId}" is private and can only be injected as a dependency.`,
    );
    this.name = 'PrivateServiceError';
  }
}
