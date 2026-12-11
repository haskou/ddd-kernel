import { KernelError } from '../../../../errors/KernelError.js';

export class FrozenServiceContainerError extends KernelError {
  constructor() {
    super(
      `The service container is compiled and cannot register new services.`,
    );
    this.name = 'FrozenServiceContainerError';
  }
}
