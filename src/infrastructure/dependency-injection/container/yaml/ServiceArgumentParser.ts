import { UnsupportedServiceArgumentError } from '../errors/UnsupportedServiceArgumentError.js';
import { ServiceReference } from '../ServiceReference.js';

const REFERENCE_PREFIX = '@';
const NULLABLE_REFERENCE_PREFIX = '@?';
const UNSUPPORTED_REFERENCE_PREFIXES = ['@tagged(', '@keyed'] as const;
const PARAMETER_PREFIX = '%';
const ENVIRONMENT_PARAMETER = /^%env\((?<name>[^)]+)\)%$/;
const TAGGED_PREFIX = '!tagged';

/**
 * Parses one `arguments` entry of `services.yaml`.
 */
export class ServiceArgumentParser {
  private parseParameter(argument: string): unknown {
    const environmentVariable =
      ENVIRONMENT_PARAMETER.exec(argument)?.groups?.name;

    if (!environmentVariable) {
      throw new UnsupportedServiceArgumentError(argument);
    }

    return process.env[environmentVariable];
  }

  private parseReference(argument: string): ServiceReference {
    if (
      UNSUPPORTED_REFERENCE_PREFIXES.some((prefix) =>
        argument.startsWith(prefix),
      )
    ) {
      throw new UnsupportedServiceArgumentError(argument);
    }

    if (argument.startsWith(NULLABLE_REFERENCE_PREFIX)) {
      return new ServiceReference(
        argument.slice(NULLABLE_REFERENCE_PREFIX.length),
        true,
      );
    }

    return new ServiceReference(argument.slice(REFERENCE_PREFIX.length));
  }

  public parse(argument: unknown): unknown {
    if (typeof argument !== 'string') {
      return argument;
    }

    if (argument.startsWith(REFERENCE_PREFIX)) {
      return this.parseReference(argument);
    }

    if (argument.startsWith(PARAMETER_PREFIX)) {
      return this.parseParameter(argument);
    }

    if (argument.startsWith(TAGGED_PREFIX)) {
      throw new UnsupportedServiceArgumentError(argument);
    }

    return argument;
  }
}
