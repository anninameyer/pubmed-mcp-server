/**
 * @fileoverview Build-time replacement for unused optional framework dependencies.
 * It must never execute in the Workers deployment; aliases apply only in Wrangler.
 * @module worker-unavailable
 */
throw new Error(
  'This optional framework feature is unavailable in the literature Worker. Use the Node deployment.',
);

export {};
