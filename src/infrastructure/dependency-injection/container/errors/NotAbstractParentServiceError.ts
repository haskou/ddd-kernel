import { KernelError } from '../../../../errors/KernelError.js';

export class NotAbstractParentServiceError extends KernelError {
  constructor(parentId: string) {
    super(`Parent service "${parentId}" must be declared abstract.`);
    this.name = 'NotAbstractParentServiceError';
  }
}
