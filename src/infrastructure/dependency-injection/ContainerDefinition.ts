import type { ExplicitServiceClass } from './ExplicitServiceClass.js';

/**
 * @deprecated Internal shape of the former `node-dependency-injection` container. No longer used.
 */
export type ContainerDefinition = {
  readonly Object?: ExplicitServiceClass;
};
