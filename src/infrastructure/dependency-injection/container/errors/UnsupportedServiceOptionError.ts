import { KernelError } from '../../../../errors/KernelError.js';

export class UnsupportedServiceOptionError extends KernelError {
  constructor(serviceId: string, option: string) {
    super(
      `Service "${serviceId}" uses unsupported option "${option}". Only class, arguments, abstract, parent, public, shared, lazy and synthetic are supported.`,
    );
    this.name = 'UnsupportedServiceOptionError';
  }
}
