import path from 'node:path';

import type { ServiceResolver } from '../../contracts/index.js';
import type { ServiceConstructor } from './container/ServiceConstructor.js';
import type { ServiceDefinition } from './container/ServiceDefinition.js';
import type { DependencyInjectionOptions } from './DependencyInjectionOptions.js';
import type { DependencyOverride } from './DependencyOverride.js';

import { ServiceAutowirer } from './container/autowire/ServiceAutowirer.js';
import { FrozenServiceContainerError } from './container/errors/FrozenServiceContainerError.js';
import { ServiceContainer } from './container/ServiceContainer.js';
import { ServiceId } from './container/ServiceId.js';
import { ServiceReference } from './container/ServiceReference.js';
import { ServicesYamlLoader } from './container/yaml/ServicesYamlLoader.js';
import { ServicesYamlWriter } from './container/yaml/ServicesYamlWriter.js';

export class DependencyInjection implements ServiceResolver {
  private static configuredInstance: DependencyInjection | undefined;
  private readonly container = new ServiceContainer();
  private readonly overrideTokenIds = new Map<unknown, string>();

  public static configure(
    options: DependencyInjectionOptions,
  ): DependencyInjection {
    DependencyInjection.configuredInstance = new DependencyInjection(options);

    return DependencyInjection.configuredInstance;
  }

  public static get instance(): DependencyInjection {
    if (!DependencyInjection.configuredInstance) {
      throw new Error('DependencyInjection has not been configured.');
    }

    return DependencyInjection.configuredInstance;
  }

  constructor(
    private readonly options: DependencyInjectionOptions = {
      containerBuild: process.env.CONTAINER_BUILD === 'true',
      servicesYamlPath: path.resolve(
        process.cwd(),
        'config',
        'container',
        'services.yaml',
      ),
      sourceDirectory: path.resolve(process.cwd(), 'src'),
    },
  ) {}

  private get definitions(): ReadonlyMap<string, ServiceDefinition> {
    return this.container.definitions;
  }

  private get aliases(): ReadonlyMap<string, string> {
    return this.container.aliases;
  }

  private get servicesYamlPath(): string {
    return path.resolve(this.options.servicesYamlPath);
  }

  private get sourceDirectory(): string {
    return path.resolve(this.options.sourceDirectory);
  }

  private getServiceClassName(serviceName: unknown): string | undefined {
    return typeof serviceName === 'function' ? serviceName.name : undefined;
  }

  private getOverrideId(prefix: string, token: unknown): string {
    const tokenName = this.getServiceClassName(token) ?? String(token);

    return `ddd-kernel.override.${prefix}.${tokenName}`;
  }

  private hasDirectService(serviceName: unknown): boolean {
    return (
      typeof serviceName === 'string' &&
      (this.definitions.has(serviceName) || this.aliases.has(serviceName))
    );
  }

  private ensureSyntheticService(id: string, value: unknown): void {
    this.container.register(id);
    this.container.set(id, value);
  }

  private idNamesService(id: string, serviceClassName: string): boolean {
    return ServiceId.namesClass(id, serviceClassName);
  }

  private getDefinitionArgumentReferences(
    definition: ServiceDefinition,
  ): string[] {
    return definition.allArguments.flatMap((argument) =>
      argument instanceof ServiceReference ? [argument.id] : [],
    );
  }

  private findConcreteChildServiceId(serviceName: unknown): string | undefined {
    const serviceClassName = this.getServiceClassName(serviceName);

    if (!serviceClassName) {
      return undefined;
    }

    const matches = [...this.definitions.entries()]
      .filter(([, definition]) => !definition.abstract)
      .filter(
        ([, definition]) =>
          definition.parent !== null &&
          this.idNamesService(definition.parent, serviceClassName),
      )
      .map(([id]) => id);

    return matches[matches.length - 1];
  }

  private findRegisteredServiceId(serviceName: unknown): string | undefined {
    const serviceClassName = this.getServiceClassName(serviceName);

    if (!serviceClassName) {
      return undefined;
    }

    const matches = [...this.definitions.keys()].filter((id) =>
      this.idNamesService(id, serviceClassName),
    );

    return matches[matches.length - 1];
  }

  private findAliasServiceId(serviceName: unknown): string | undefined {
    const serviceClassName = this.getServiceClassName(serviceName);

    if (!serviceClassName) {
      return undefined;
    }

    const matches = [...this.aliases.keys()].filter((id) =>
      this.idNamesService(id, serviceClassName),
    );

    return matches[matches.length - 1];
  }

  private findReferencedServiceIds(serviceName: unknown): string[] {
    const serviceClassName = this.getServiceClassName(serviceName);

    if (!serviceClassName) {
      return [];
    }

    return [
      ...new Set(
        [...this.definitions.values()]
          .flatMap((definition) =>
            this.getDefinitionArgumentReferences(definition),
          )
          .filter((id) => this.idNamesService(id, serviceClassName)),
      ),
    ];
  }

  private getOverrideTokenIds(token: unknown): string[] {
    const tokenIds = [
      this.findRegisteredServiceId(token),
      this.findAliasServiceId(token),
      ...this.findReferencedServiceIds(token),
    ].filter((id): id is string => id !== undefined);
    const existingTokenIds = [...new Set(tokenIds)];

    if (existingTokenIds.length > 0) {
      return existingTokenIds;
    }

    const overrideTokenId = this.getOverrideId('token', token);

    this.ensureSyntheticService(overrideTokenId, undefined);

    return [overrideTokenId];
  }

  private getOverrideClassServiceId(
    ClassDefinition: ServiceConstructor,
  ): string {
    const registeredServiceId = this.findRegisteredServiceId(ClassDefinition);

    if (registeredServiceId) {
      return registeredServiceId;
    }

    const overrideClassId = this.getOverrideId('class', ClassDefinition);

    this.container.register(overrideClassId, ClassDefinition);

    return overrideClassId;
  }

  private applyClassOverride(override: DependencyOverride): void {
    if (!('useClass' in override)) {
      return;
    }

    const tokenIds = this.getOverrideTokenIds(override.token);
    const classId = this.getOverrideClassServiceId(override.useClass);

    this.overrideTokenIds.set(override.token, tokenIds[0]);
    for (const tokenId of tokenIds) {
      this.container.setAlias(tokenId, classId);
    }
  }

  private applyFactoryOverride(override: DependencyOverride): void {
    if (!('useFactory' in override)) {
      return;
    }

    const tokenIds = this.getOverrideTokenIds(override.token);
    const factoryId = this.getOverrideId('factory', override.token);

    this.ensureSyntheticService(factoryId, override.useFactory(this));
    this.overrideTokenIds.set(override.token, tokenIds[0]);
    for (const tokenId of tokenIds) {
      this.container.setAlias(tokenId, factoryId);
    }
  }

  private applyValueOverride(override: DependencyOverride): void {
    if (!('useValue' in override)) {
      return;
    }

    const tokenIds = this.getOverrideTokenIds(override.token);
    const valueId = this.getOverrideId('value', override.token);

    this.ensureSyntheticService(valueId, override.useValue);
    this.overrideTokenIds.set(override.token, tokenIds[0]);
    for (const tokenId of tokenIds) {
      this.container.setAlias(tokenId, valueId);
    }
  }

  private applyOverrides(): void {
    for (const override of this.options.overrides ?? []) {
      this.applyClassOverride(override);
      this.applyFactoryOverride(override);
      this.applyValueOverride(override);
    }
  }

  private registerParentAliases(): void {
    for (const [id, definition] of this.definitions.entries()) {
      if (definition.abstract || definition.parent === null) {
        continue;
      }

      this.container.setAlias(definition.parent, id);
    }
  }

  private async buildContainer(writer: ServicesYamlWriter): Promise<void> {
    await new ServiceAutowirer(this.container, this.sourceDirectory).process();
    this.registerParentAliases();

    const servicesYaml = writer.toYaml(this.container);

    await this.compileContainer();
    await writer.write(this.servicesYamlPath, servicesYaml);
  }

  private async compileContainer(): Promise<void> {
    this.applyOverrides();
    await this.container.compile();
  }

  private async loadContainer(): Promise<void> {
    await new ServicesYamlLoader(this.container, this.sourceDirectory).load(
      this.servicesYamlPath,
    );
    this.registerParentAliases();
    await this.compileContainer();
  }

  /**
   * Builds or loads the container, applies the overrides and compiles it. A
   * generated `services.yaml` is written only once the container compiles,
   * and without the overrides. Compiling again is a no-op, unless overrides
   * would have to be registered in the compiled container.
   */
  public async compile(): Promise<void> {
    if (this.container.frozen) {
      if ((this.options.overrides ?? []).length > 0) {
        throw new FrozenServiceContainerError();
      }

      return;
    }

    await (this.options.containerBuild
      ? this.buildContainer(new ServicesYamlWriter())
      : this.loadContainer());
  }

  public getService<T>(serviceName: unknown): T {
    const overrideTokenId = this.overrideTokenIds.get(serviceName);

    if (overrideTokenId) {
      return this.container.get<T>(overrideTokenId);
    }

    const aliasServiceId = this.findAliasServiceId(serviceName);

    if (aliasServiceId) {
      return this.container.get<T>(aliasServiceId);
    }

    const childServiceId = this.findConcreteChildServiceId(serviceName);

    if (childServiceId) {
      return this.container.get<T>(childServiceId);
    }

    const registeredServiceId = this.findRegisteredServiceId(serviceName);

    if (registeredServiceId) {
      return this.container.get<T>(registeredServiceId);
    }

    return this.container.get<T>(serviceName);
  }

  public hasService(serviceName: unknown): boolean {
    return (
      this.overrideTokenIds.has(serviceName) ||
      this.findAliasServiceId(serviceName) !== undefined ||
      this.findConcreteChildServiceId(serviceName) !== undefined ||
      this.findRegisteredServiceId(serviceName) !== undefined ||
      this.hasDirectService(serviceName)
    );
  }
}

export default DependencyInjection;
