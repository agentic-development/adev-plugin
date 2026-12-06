const ALLOWED_PREFIXES = ['AB-', 'CD-'];

/**
 * Whether a normalized SKU carries an allowed prefix.
 *
 * @param {string} sku
 * @returns {boolean}
 * @throws nothing
 */
export function isAllowedSku(sku) {
  return ALLOWED_PREFIXES.some((prefix) => String(sku).startsWith(prefix));
}
