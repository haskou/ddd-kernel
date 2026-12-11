import { KernelError } from '../../../../errors/KernelError.js';

export class UnsupportedServiceArgumentError extends KernelError {
  constructor(argument: string) {
    super(
      `Service argument "${argument}" is not supported. Use "@id", "@?id", "%env(NAME)%" or a literal value.`,
    );
    this.name = 'UnsupportedServiceArgumentError';
  }
}
