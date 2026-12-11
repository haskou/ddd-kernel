import { KernelError } from '../../../../errors/KernelError.js';

export class InvalidServiceRequestError extends KernelError {
  constructor(request: unknown) {
    super(
      `Services can only be requested by id or class, received "${String(request)}".`,
    );
    this.name = 'InvalidServiceRequestError';
  }
}
