import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { stringify } from 'yaml';

import type { ServiceContainer } from '../ServiceContainer.js';
import type { ServiceDefinition } from '../ServiceDefinition.js';

import { ServiceDefinitionArguments } from '../ServiceDefinitionArguments.js';
import { ServiceId } from '../ServiceId.js';
import { ServiceReference } from '../ServiceReference.js';
import { ServiceDefinitionOption } from './ServiceDefinitionOption.js';

const REFERENCE_PREFIX = '@';

/**
 * Writes the definitions and aliases of a container built by the autowirer as
 * `services.yaml`. Autowired definitions only hold a class, service
 * references and, optionally, the abstract flag and a parent.
 *
 * A definition and an alias cannot share a key in the file. When an abstract
 * class is aliased to its implementation, the alias is written, so the
 * contract still resolves when the file is loaded, and the arguments its
 * children inherit are written into each child's own arguments.
 */
export class ServicesYamlWriter {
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
    const entry: Record<string, unknown> = {};

    entry[ServiceDefinitionOption.CLASS] = ServiceId.toClassPath(serviceId);
    entry[ServiceDefinitionOption.ARGUMENTS] = this.getWrittenArguments(
      definition,
      container,
    )
      .filter(
        (argument): argument is ServiceReference =>
          argument instanceof ServiceReference,
      )
      .map((reference) => `${REFERENCE_PREFIX}${reference.id}`);

    if (definition.abstract) {
      entry[ServiceDefinitionOption.ABSTRACT] = true;
    }

    if (definition.parent !== null) {
      entry[ServiceDefinitionOption.PARENT] = definition.parent;
    }

    return entry;
  }

  public toYaml(container: ServiceContainer): string {
    const services: Record<string, unknown> = {};

    for (const [serviceId, definition] of container.definitions) {
      services[serviceId] = this.serializeDefinition(
        serviceId,
        definition,
        container,
      );
    }

    for (const [alias, serviceId] of container.aliases) {
      services[alias] = `${REFERENCE_PREFIX}${serviceId}`;
    }

    return stringify({ services }, { singleQuote: true });
  }

  public async write(filePath: string, content: string): Promise<void> {
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, content, 'utf8');
  }
}
