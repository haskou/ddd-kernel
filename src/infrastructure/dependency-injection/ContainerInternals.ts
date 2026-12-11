import type { DefinitionMetadata } from './DefinitionMetadata.js';

/**
 * @deprecated Internal shape of the former `node-dependency-injection` container. No longer used.
 */
export type ContainerInternals = {
  readonly _alias?: Map<string, string>;
  readonly _definitions?: Map<string, DefinitionMetadata>;
};
