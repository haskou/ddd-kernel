import type { ServiceDefinition } from './ServiceDefinition.js';

import { AbstractServiceError } from './errors/AbstractServiceError.js';
import { CircularServiceReferenceError } from './errors/CircularServiceReferenceError.js';
import { PrivateServiceError } from './errors/PrivateServiceError.js';
import { ServiceNotFoundError } from './errors/ServiceNotFoundError.js';
import { ServiceDefinitionArguments } from './ServiceDefinitionArguments.js';
import { ServiceReference } from './ServiceReference.js';

/**
 * Builds service instances on demand and caches shared ones.
 *
 * Aliases are followed a single hop and constructor arguments are resolved in
 * declaration order, followed by the arguments of the abstract parent.
 */
export class ServiceInstanceResolver {
  readonly #arguments: ServiceDefinitionArguments;
  readonly #resolutionPath: string[] = [];

  constructor(
    private readonly definitions: ReadonlyMap<string, ServiceDefinition>,
    private readonly aliases: ReadonlyMap<string, string>,
    private readonly instances: Map<string, unknown>,
  ) {
    this.#arguments = new ServiceDefinitionArguments(definitions);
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
      const dependencies = this.#arguments
        .of(definition)
        .map((argument) => this.resolveArgument(argument));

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
