/**
 * @deprecated Internal shape of the former `node-dependency-injection` container. No longer used.
 */
export type DefinitionMetadata = {
  readonly _abstract?: boolean;
  readonly _appendArgs?: unknown[];
  readonly _args?: unknown[];
  readonly _overrideArgs?: unknown[];
  readonly _parent?: string | null;
};
