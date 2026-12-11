import type { ServiceDefinition } from './ServiceDefinition.js';

import { NotAbstractParentServiceError } from './errors/NotAbstractParentServiceError.js';

/**
 * Constructor arguments of a definition: its own arguments followed by the
 * arguments its abstract parent declares for children. Parents that are not
 * registered contribute nothing.
 */
export class ServiceDefinitionArguments {
  constructor(
    private readonly definitions: ReadonlyMap<string, ServiceDefinition>,
  ) {}

  private getParentArguments(
    definition: ServiceDefinition,
  ): readonly unknown[] {
    if (!definition.parent) {
      return [];
    }

    const parentDefinition = this.definitions.get(definition.parent);

    if (!parentDefinition) {
      return [];
    }

    if (!parentDefinition.abstract) {
      throw new NotAbstractParentServiceError(definition.parent);
    }

    return parentDefinition.appendArgs;
  }

  public of(definition: ServiceDefinition): readonly unknown[] {
    return [...definition.args, ...this.getParentArguments(definition)];
  }
}
