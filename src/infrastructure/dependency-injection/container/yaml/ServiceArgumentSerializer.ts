import { ServiceReference } from '../ServiceReference.js';

const REFERENCE_PREFIX = '@';
const NULLABLE_REFERENCE_PREFIX = '@?';

/**
 * Serializes a definition argument into its `services.yaml` form.
 */
export class ServiceArgumentSerializer {
  public serialize(argument: unknown): unknown {
    if (!(argument instanceof ServiceReference)) {
      return argument;
    }

    return `${argument.nullable ? NULLABLE_REFERENCE_PREFIX : REFERENCE_PREFIX}${argument.id}`;
  }
}
