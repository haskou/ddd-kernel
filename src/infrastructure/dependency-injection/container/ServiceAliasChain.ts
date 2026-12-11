import type { ServiceDefinition } from './ServiceDefinition.js';

import { CircularServiceReferenceError } from './errors/CircularServiceReferenceError.js';

/**
 * Follows aliases to the service they finally name, so a contract aliased to
 * an abstract class that is itself aliased to its implementation resolves to
 * that implementation.
 */
export class ServiceAliasChain {
  constructor(
    private readonly definitions: ReadonlyMap<string, ServiceDefinition>,
    private readonly aliases: ReadonlyMap<string, string>,
  ) {}

  public isRegistered(serviceId: string): boolean {
    return this.definitions.has(this.target(serviceId));
  }

  public target(serviceId: string): string {
    const visited = [serviceId];
    let targetId = serviceId;

    for (
      let nextId = this.aliases.get(targetId);
      nextId !== undefined;
      nextId = this.aliases.get(targetId)
    ) {
      if (visited.includes(nextId)) {
        throw new CircularServiceReferenceError([...visited, nextId]);
      }

      visited.push(nextId);
      targetId = nextId;
    }

    return targetId;
  }
}
