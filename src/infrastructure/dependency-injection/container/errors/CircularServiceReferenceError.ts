import { KernelError } from '../../../../errors/KernelError.js';

export class CircularServiceReferenceError extends KernelError {
  constructor(resolutionPath: readonly string[]) {
    super(
      `Circular service reference detected: ${resolutionPath.join(' -> ')}.`,
    );
    this.name = 'CircularServiceReferenceError';
  }
}
