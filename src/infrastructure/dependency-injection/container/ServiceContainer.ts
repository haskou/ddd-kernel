import type { ServiceConstructor } from './ServiceConstructor.js';
import type { ServiceLogger } from './ServiceLogger.js';

import { FrozenServiceContainerError } from './errors/FrozenServiceContainerError.js';
import { InvalidServiceRequestError } from './errors/InvalidServiceRequestError.js';
import { ServiceNotFoundError } from './errors/ServiceNotFoundError.js';
import { ServiceDefinition } from './ServiceDefinition.js';
import { ServiceGraphValidator } from './ServiceGraphValidator.js';
import { ServiceInstanceResolver } from './ServiceInstanceResolver.js';

/**
 * Registry of service definitions and aliases.
 *
 * Definitions can be registered until the container is compiled. Compiling
 * validates the wiring of every non-lazy service, so missing references,
 * cycles and invalid parents surface at startup. Instances are created when
 * they are first requested, so classes that are not services, such as
 * entities or value objects, are never constructed by the container.
 */
export class ServiceContainer {
  readonly #aliases = new Map<string, string>();
  readonly #definitions = new Map<string, ServiceDefinition>();
  #frozen = false;
  readonly #instances = new Map<string, unknown>();
  readonly #resolver = new ServiceInstanceResolver(
    this.#definitions,
    this.#aliases,
    this.#instances,
  );

  public logger: ServiceLogger = console;

  public get aliases(): ReadonlyMap<string, string> {
    return this.#aliases;
  }

  public get definitions(): ReadonlyMap<string, ServiceDefinition> {
    return this.#definitions;
  }

  public get frozen(): boolean {
    return this.#frozen;
  }

  private getRequestedServiceId(request: unknown): string {
    if (typeof request === 'string') {
      return request;
    }

    if (typeof request !== 'function') {
      throw new InvalidServiceRequestError(request);
    }

    for (const [serviceId, definition] of this.#definitions) {
      if (definition.serviceClass === request) {
        return serviceId;
      }
    }

    throw new ServiceNotFoundError(request.name);
  }

  public compile(): Promise<void> {
    return new Promise((resolve) => {
      if (!this.#frozen) {
        new ServiceGraphValidator(this.#definitions, this.#aliases).validate();
        this.#frozen = true;
      }

      resolve();
    });
  }

  public get<T = unknown>(request: unknown): T {
    return this.#resolver.resolve(this.getRequestedServiceId(request)) as T;
  }

  public hasAlias(alias: string): boolean {
    return this.#aliases.has(alias);
  }

  public hasDefinition(serviceId: string): boolean {
    return this.#definitions.has(serviceId);
  }

  public register(
    serviceId: string,
    serviceClass: ServiceConstructor | null = null,
  ): ServiceDefinition {
    return this.setDefinition(serviceId, new ServiceDefinition(serviceClass));
  }

  public set(serviceId: string, instance: unknown): void {
    this.#instances.set(serviceId, instance);
  }

  public setAlias(alias: string, serviceId: string): void {
    this.#aliases.set(alias, serviceId);
  }

  public setDefinition(
    serviceId: string,
    definition: ServiceDefinition,
  ): ServiceDefinition {
    if (this.#frozen) {
      throw new FrozenServiceContainerError();
    }

    this.#definitions.set(serviceId, definition);

    return definition;
  }
}
