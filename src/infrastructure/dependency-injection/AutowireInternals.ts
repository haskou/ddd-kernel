/**
 * @deprecated Internal shape of the former `node-dependency-injection` container. No longer used.
 */
export type AutowireInternals = {
  _getLegacyServiceId: (...args: unknown[]) => Promise<string>;
};
