import type { ServiceDefinition } from './ServiceDefinition.js';

import { CircularServiceReferenceError } from './errors/CircularServiceReferenceError.js';
import { NotAbstractParentServiceError } from './errors/NotAbstractParentServiceError.js';

/**
 * Constructor arguments of a definition: its own arguments followed by the
 * arguments each abstract ancestor declares for its children, nearest first.
 * Ancestors that are not registered contribute nothing.
 */
export class ServiceDefinitionArguments {
  constructor(
    private readonly definitions: ReadonlyMap<string, ServiceDefinition>,
  ) {}

  private getInheritedArguments(
    definition: ServiceDefinition,
    inheritancePath: readonly string[],
  ): readonly unknown[] {
    if (!definition.parent) {
      return [];
    }

    if (inheritancePath.includes(definition.parent)) {
      throw new CircularServiceReferenceError([
        ...inheritancePath,
        definition.parent,
      ]);
    }

    const parentDefinition = this.definitions.get(definition.parent);

    if (!parentDefinition) {
      return [];
    }

    if (!parentDefinition.abstract) {
      throw new NotAbstractParentServiceError(definition.parent);
    }

    return [
      ...parentDefinition.appendArgs,
      ...this.getInheritedArguments(parentDefinition, [
        ...inheritancePath,
        definition.parent,
      ]),
    ];
  }

  public of(definition: ServiceDefinition): readonly unknown[] {
    return [...definition.args, ...this.getInheritedArguments(definition, [])];
  }
}
