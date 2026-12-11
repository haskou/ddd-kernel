import type { ServiceDefinition } from './ServiceDefinition.js';

import { AbstractServiceError } from './errors/AbstractServiceError.js';
import { CircularServiceReferenceError } from './errors/CircularServiceReferenceError.js';
import { PrivateServiceError } from './errors/PrivateServiceError.js';
import { ServiceNotFoundError } from './errors/ServiceNotFoundError.js';
import { ServiceAliasChain } from './ServiceAliasChain.js';
import { ServiceDefinitionArguments } from './ServiceDefinitionArguments.js';
import { ServiceReference } from './ServiceReference.js';

/**
 * Builds service instances and caches shared ones.
 *
 * Aliases are followed to the service they finally name and constructor
 * arguments are resolved in
 * declaration order, followed by the arguments of the abstract parent.
 */
export class ServiceInstanceResolver {
  readonly #aliasChain: ServiceAliasChain;
  readonly #arguments: ServiceDefinitionArguments;
  readonly #resolutionPath: string[] = [];

  constructor(
    private readonly definitions: ReadonlyMap<string, ServiceDefinition>,
    aliases: ReadonlyMap<string, string>,
    private readonly instances: Map<string, unknown>,
  ) {
    this.#aliasChain = new ServiceAliasChain(definitions, aliases);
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

    if (argument.nullable && !this.#aliasChain.isRegistered(argument.id)) {
      return null;
    }

    return this.resolve(argument.id, true);
  }

  /**
   * Instantiates every non-lazy service, as node-dependency-injection did when
   * compiling, so constructor errors surface at startup and constructor side
   * effects run once. Shared instances are cached.
   */
  public instantiateEagerServices(): void {
    for (const [serviceId, definition] of this.definitions) {
      if (definition.isInstantiable && !definition.lazy) {
        this.resolve(serviceId, true);
      }
    }
  }

  public resolve(serviceId: string, asDependency = false): unknown {
    const targetId = this.#aliasChain.target(serviceId);
    const definition = this.getResolvableDefinition(targetId, asDependency);

    if (definition.synthetic) {
      return this.instances.get(targetId);
    }

    return definition.shared
      ? this.getSharedInstance(targetId, definition)
      : this.instantiate(targetId, definition);
  }
}
