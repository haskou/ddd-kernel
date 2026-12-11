export const ServiceDefinitionOption = {
  ABSTRACT: 'abstract',
  ARGUMENTS: 'arguments',
  CLASS: 'class',
  LAZY: 'lazy',
  MAIN: 'main',
  PARENT: 'parent',
  PUBLIC: 'public',
  SHARED: 'shared',
  SYNTHETIC: 'synthetic',
} as const;

export const SUPPORTED_SERVICE_DEFINITION_OPTIONS: ReadonlySet<string> =
  new Set(Object.values(ServiceDefinitionOption));
