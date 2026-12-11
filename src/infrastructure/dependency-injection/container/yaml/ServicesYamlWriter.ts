import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { stringify } from 'yaml';

import type { ServiceContainer } from '../ServiceContainer.js';
import type { ServiceDefinition } from '../ServiceDefinition.js';

import { ServiceId } from '../ServiceId.js';
import { ServiceArgumentSerializer } from './ServiceArgumentSerializer.js';
import { ServiceDefinitionOption } from './ServiceDefinitionOption.js';

const ALIAS_PREFIX = '@';

/**
 * Writes the definitions and aliases of a container as `services.yaml`.
 */
export class ServicesYamlWriter {
  readonly #argumentSerializer = new ServiceArgumentSerializer();

  private serializeDefinition(
    serviceId: string,
    definition: ServiceDefinition,
  ): Record<string, unknown> {
    if (definition.synthetic) {
      return { [ServiceDefinitionOption.SYNTHETIC]: true };
    }

    const entry: Record<string, unknown> = {};

    entry[ServiceDefinitionOption.CLASS] = ServiceId.toClassPath(serviceId);
    entry[ServiceDefinitionOption.ARGUMENTS] = definition.allArguments.map(
      (argument) => this.#argumentSerializer.serialize(argument),
    );

    if (definition.abstract) {
      entry[ServiceDefinitionOption.ABSTRACT] = true;
    }

    if (definition.parent !== null) {
      entry[ServiceDefinitionOption.PARENT] = definition.parent;
    }

    if (definition.lazy) {
      entry[ServiceDefinitionOption.LAZY] = true;
    }

    if (!definition.public) {
      entry[ServiceDefinitionOption.PUBLIC] = false;
    }

    if (!definition.shared) {
      entry[ServiceDefinitionOption.SHARED] = false;
    }

    return entry;
  }

  public async write(
    filePath: string,
    container: ServiceContainer,
  ): Promise<void> {
    const services: Record<string, unknown> = {};

    for (const [serviceId, definition] of container.definitions) {
      services[serviceId] = this.serializeDefinition(serviceId, definition);
    }

    for (const [alias, serviceId] of container.aliases) {
      services[alias] = `${ALIAS_PREFIX}${serviceId}`;
    }

    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(
      filePath,
      stringify({ services }, { singleQuote: true }),
      'utf8',
    );
  }
}
