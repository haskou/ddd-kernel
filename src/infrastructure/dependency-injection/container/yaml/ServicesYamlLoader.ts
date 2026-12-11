import { readFile } from 'node:fs/promises';
import { parse } from 'yaml';

import type { ServiceContainer } from '../ServiceContainer.js';

import { InvalidServicesFileError } from '../errors/InvalidServicesFileError.js';
import { ServicesFileNotFoundError } from '../errors/ServicesFileNotFoundError.js';
import { ServiceArgumentParser } from './ServiceArgumentParser.js';
import { ServiceClassResolver } from './ServiceClassResolver.js';
import { ServiceDefinitionParser } from './ServiceDefinitionParser.js';

const SERVICES_SECTION = 'services';

/**
 * Loads a `services.yaml` file into a container.
 */
export class ServicesYamlLoader {
  constructor(
    private readonly container: ServiceContainer,
    private readonly sourceDirectory: string,
  ) {}

  private ensureSectionsAreSupported(
    filePath: string,
    sections: Readonly<Record<string, unknown>>,
  ): void {
    const unsupportedSection = Object.keys(sections).find(
      (section) => section !== SERVICES_SECTION,
    );

    if (unsupportedSection) {
      throw new InvalidServicesFileError(
        filePath,
        `section "${unsupportedSection}" is not supported.`,
      );
    }
  }

  private getServices(
    filePath: string,
    document: unknown,
  ): Readonly<Record<string, unknown>> {
    if (document === null || document === undefined) {
      return {};
    }

    if (typeof document !== 'object' || Array.isArray(document)) {
      throw new InvalidServicesFileError(filePath, 'the root must be a map.');
    }

    const sections = document as Readonly<Record<string, unknown>>;

    this.ensureSectionsAreSupported(filePath, sections);

    const services = sections[SERVICES_SECTION] ?? {};

    if (typeof services !== 'object' || Array.isArray(services)) {
      throw new InvalidServicesFileError(
        filePath,
        `"${SERVICES_SECTION}" must be a map.`,
      );
    }

    return services as Readonly<Record<string, unknown>>;
  }

  private async parse(filePath: string): Promise<unknown> {
    let content: string;

    try {
      content = await readFile(filePath, 'utf8');
    } catch {
      throw new ServicesFileNotFoundError(filePath);
    }

    try {
      return parse(content);
    } catch (error: unknown) {
      throw new InvalidServicesFileError(
        filePath,
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  public async load(filePath: string): Promise<void> {
    const services = this.getServices(filePath, await this.parse(filePath));
    const definitionParser = new ServiceDefinitionParser(
      this.container,
      new ServiceClassResolver(this.sourceDirectory),
      new ServiceArgumentParser(),
      filePath,
    );

    for (const [serviceId, entry] of Object.entries(services)) {
      await definitionParser.register(serviceId, entry);
    }
  }
}
