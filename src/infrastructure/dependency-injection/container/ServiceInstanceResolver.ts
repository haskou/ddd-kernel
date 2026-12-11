import type { ServiceDefinition } from './ServiceDefinition.js';

import { AbstractServiceError } from './errors/AbstractServiceError.js';
import { CircularServiceReferenceError } from './errors/CircularServiceReferenceError.js';
import { NotAbstractParentServiceError } from './errors/NotAbstractParentServiceError.js';
import { PrivateServiceError } from './errors/PrivateServiceError.js';
import { ServiceNotFoundError } from './errors/ServiceNotFoundError.js';
import { ServiceReference } from './ServiceReference.js';

/**
 * Builds and caches service instances from registered definitions.
 *
 * Aliases are followed a single hop, constructor arguments are resolved in
 * declaration order and abstract parents contribute their arguments after the
 * child arguments.
 */
export class ServiceInstanceResolver {
  readonly #resolutionPath: string[] = [];

  constructor(
    private readonly definitions: ReadonlyMap<string, ServiceDefinition>,
    private readonly aliases: ReadonlyMap<string, string>,
    private readonly instances: Map<string, unknown>,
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

  private getResolvableDefinition(
    serviceId: string,
    asDependency: boolean,
  ): ServiceDefinition {
    const definition = this.definitions.get(serviceId);

    if (!definition) {
      throw new ServiceNotFoundError(serviceId);
    }

    if (!definition.public && !asDependency) {
      throw new PrivateServiceError(serviceId);
    }

    if (definition.abstract) {
      throw new AbstractServiceError(serviceId);
    }

    return definition;
  }

  private getSharedInstance(
    serviceId: string,
    definition: ServiceDefinition,
  ): unknown {
    if (this.instances.has(serviceId)) {
      return this.instances.get(serviceId);
    }

    const instance = this.instantiate(serviceId, definition);

    this.instances.set(serviceId, instance);

    return instance;
  }

  private instantiate(
    serviceId: string,
    definition: ServiceDefinition,
  ): unknown {
    if (this.#resolutionPath.includes(serviceId)) {
      throw new CircularServiceReferenceError([
        ...this.#resolutionPath,
        serviceId,
      ]);
    }

    this.#resolutionPath.push(serviceId);

    try {
      const dependencies = [
        ...definition.args,
        ...this.getParentArguments(definition),
      ].map((argument) => this.resolveArgument(argument));

      return definition.serviceClass
        ? Reflect.construct(definition.serviceClass, dependencies)
        : undefined;
    } finally {
      this.#resolutionPath.pop();
    }
  }

  private resolveArgument(argument: unknown): unknown {
    if (!(argument instanceof ServiceReference)) {
      return argument;
    }

    if (argument.nullable && !this.definitions.has(argument.id)) {
      return null;
    }

    return this.resolve(argument.id, true);
  }

  public instantiateEagerServices(): void {
    for (const [serviceId, definition] of this.definitions) {
      if (
        this.instances.has(serviceId) ||
        definition.lazy ||
        definition.abstract
      ) {
        continue;
      }

      this.instances.set(
        serviceId,
        definition.synthetic
          ? undefined
          : this.instantiate(serviceId, definition),
      );
    }
  }

  public resolve(serviceId: string, asDependency = false): unknown {
    const targetId = this.aliases.get(serviceId) ?? serviceId;
    const definition = this.getResolvableDefinition(targetId, asDependency);

    if (definition.synthetic) {
      return this.instances.get(targetId);
    }

    return definition.shared
      ? this.getSharedInstance(targetId, definition)
      : this.instantiate(targetId, definition);
  }
}
