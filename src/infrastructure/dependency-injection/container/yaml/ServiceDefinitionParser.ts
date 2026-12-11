import type { ServiceContainer } from '../ServiceContainer.js';
import type { ServiceArgumentParser } from './ServiceArgumentParser.js';
import type { ServiceClassResolver } from './ServiceClassResolver.js';
import type { ServiceDefinitionEntry } from './ServiceDefinitionEntry.js';

import { InvalidServicesFileError } from '../errors/InvalidServicesFileError.js';
import { UnsupportedServiceOptionError } from '../errors/UnsupportedServiceOptionError.js';
import { ServiceDefinition } from '../ServiceDefinition.js';
import { SUPPORTED_SERVICE_DEFINITION_OPTIONS } from './ServiceDefinitionOption.js';

const ALIAS_PREFIX = '@';

/**
 * Registers one `services.yaml` entry, either an alias (`"@target"`) or a
 * service definition, into the container.
 */
export class ServiceDefinitionParser {
  constructor(
    private readonly container: ServiceContainer,
    private readonly classResolver: ServiceClassResolver,
    private readonly argumentParser: ServiceArgumentParser,
    private readonly filePath: string,
  ) {}

  private async createDefinition(
    serviceId: string,
    entry: ServiceDefinitionEntry,
  ): Promise<ServiceDefinition> {
    if (entry.synthetic === true) {
      return new ServiceDefinition();
    }

    if (typeof entry.class !== 'string') {
      throw new InvalidServicesFileError(
        this.filePath,
        `service "${serviceId}" must declare a class.`,
      );
    }

    const definition = new ServiceDefinition(
      await this.classResolver.resolve(
        entry.class,
        typeof entry.main === 'string' ? entry.main : undefined,
      ),
    );

    definition.abstract = entry.abstract === true;
    definition.lazy = entry.lazy === true;
    definition.parent = typeof entry.parent === 'string' ? entry.parent : null;
    definition.public = entry.public !== false;
    definition.shared = entry.shared !== false;

    for (const argument of this.getArguments(serviceId, entry)) {
      definition.addArgument(
        this.argumentParser.parse(argument),
        definition.abstract,
      );
    }

    return definition;
  }

  private ensureOptionsAreSupported(
    serviceId: string,
    entry: ServiceDefinitionEntry,
  ): void {
    const unsupportedOption = Object.keys(entry).find(
      (option) => !SUPPORTED_SERVICE_DEFINITION_OPTIONS.has(option),
    );

    if (unsupportedOption) {
      throw new UnsupportedServiceOptionError(serviceId, unsupportedOption);
    }
  }

  private getArguments(
    serviceId: string,
    entry: ServiceDefinitionEntry,
  ): readonly unknown[] {
    if (entry.arguments === undefined || entry.arguments === null) {
      return [];
    }

    if (!Array.isArray(entry.arguments)) {
      throw new InvalidServicesFileError(
        this.filePath,
        `arguments of service "${serviceId}" must be a list.`,
      );
    }

    return entry.arguments;
  }

  public async register(serviceId: string, entry: unknown): Promise<void> {
    if (typeof entry === 'string') {
      this.container.setAlias(
        serviceId,
        entry.startsWith(ALIAS_PREFIX)
          ? entry.slice(ALIAS_PREFIX.length)
          : entry,
      );

      return;
    }

    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new InvalidServicesFileError(
        this.filePath,
        `service "${serviceId}" must be an alias string or a definition object.`,
      );
    }

    const definitionEntry = entry as ServiceDefinitionEntry;

    this.ensureOptionsAreSupported(serviceId, definitionEntry);
    this.container.setDefinition(
      serviceId,
      await this.createDefinition(serviceId, definitionEntry),
    );
  }
}
