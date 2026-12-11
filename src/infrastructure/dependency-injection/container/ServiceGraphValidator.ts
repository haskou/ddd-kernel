import type { ServiceDefinition } from './ServiceDefinition.js';

import { AbstractServiceError } from './errors/AbstractServiceError.js';
import { CircularServiceReferenceError } from './errors/CircularServiceReferenceError.js';
import { ServiceNotFoundError } from './errors/ServiceNotFoundError.js';
import { ServiceAliasChain } from './ServiceAliasChain.js';
import { ServiceDefinitionArguments } from './ServiceDefinitionArguments.js';
import { ServiceReference } from './ServiceReference.js';

/**
 * Checks, without instantiating anything, that every non-lazy service can be
 * built: its references point to registered, non-abstract services, its
 * parents are abstract and no reference cycle exists.
 */
export class ServiceGraphValidator {
  readonly #aliasChain: ServiceAliasChain;
  readonly #arguments: ServiceDefinitionArguments;
  readonly #validated = new Set<string>();

  constructor(
    private readonly definitions: ReadonlyMap<string, ServiceDefinition>,
    aliases: ReadonlyMap<string, string>,
  ) {
    this.#aliasChain = new ServiceAliasChain(definitions, aliases);
    this.#arguments = new ServiceDefinitionArguments(definitions);
  }

  private getReferencedServiceId(argument: unknown): string | undefined {
    if (!(argument instanceof ServiceReference)) {
      return undefined;
    }

    if (argument.nullable && !this.#aliasChain.isRegistered(argument.id)) {
      return undefined;
    }

    return this.#aliasChain.target(argument.id);
  }

  private validateService(
    serviceId: string,
    resolutionPath: readonly string[],
  ): void {
    if (resolutionPath.includes(serviceId)) {
      throw new CircularServiceReferenceError([...resolutionPath, serviceId]);
    }

    if (this.#validated.has(serviceId)) {
      return;
    }

    const definition = this.definitions.get(serviceId);

    if (!definition) {
      throw new ServiceNotFoundError(serviceId);
    }

    if (definition.abstract) {
      throw new AbstractServiceError(serviceId);
    }

    for (const argument of this.#arguments.of(definition)) {
      const referencedServiceId = this.getReferencedServiceId(argument);

      if (referencedServiceId !== undefined) {
        this.validateService(referencedServiceId, [
          ...resolutionPath,
          serviceId,
        ]);
      }
    }

    this.#validated.add(serviceId);
  }

  public validate(): void {
    for (const [serviceId, definition] of this.definitions) {
      if (definition.isInstantiable && !definition.lazy) {
        this.validateService(serviceId, []);
      }
    }
  }
}
