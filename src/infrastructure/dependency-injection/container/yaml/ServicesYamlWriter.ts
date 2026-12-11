import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { stringify } from 'yaml';

import type { ServiceContainer } from '../ServiceContainer.js';
import type { ServiceDefinition } from '../ServiceDefinition.js';

import { ServiceDefinitionArguments } from '../ServiceDefinitionArguments.js';
import { ServiceId } from '../ServiceId.js';
import { ServiceArgumentSerializer } from './ServiceArgumentSerializer.js';
import { ServiceDefinitionOption } from './ServiceDefinitionOption.js';

const ALIAS_PREFIX = '@';

/**
 * Writes the definitions and aliases of a container as `services.yaml`.
 *
 * A definition and an alias cannot share a key in the file. When an abstract
 * class is aliased to its implementation, the alias is written, so the
 * contract still resolves when the file is loaded, and the arguments its
 * children inherit are written into each child's own arguments.
 */
export class ServicesYamlWriter {
  readonly #argumentSerializer = new ServiceArgumentSerializer();

  private getWrittenArguments(
    definition: ServiceDefinition,
    container: ServiceContainer,
  ): readonly unknown[] {
    if (
      definition.abstract ||
      definition.parent === null ||
      !container.hasAlias(definition.parent)
    ) {
      return definition.allArguments;
    }

    return new ServiceDefinitionArguments(container.definitions).of(definition);
  }

  private serializeDefinition(
    serviceId: string,
    definition: ServiceDefinition,
    container: ServiceContainer,
  ): Record<string, unknown> {
    if (definition.synthetic) {
      return { [ServiceDefinitionOption.SYNTHETIC]: true };
    }

    const entry: Record<string, unknown> = {};

    entry[ServiceDefinitionOption.CLASS] = ServiceId.toClassPath(serviceId);
    entry[ServiceDefinitionOption.ARGUMENTS] = this.getWrittenArguments(
      definition,
      container,
    ).map((argument) => this.#argumentSerializer.serialize(argument));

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
      services[serviceId] = this.serializeDefinition(
        serviceId,
        definition,
        container,
      );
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
