type Fields = Record<string, unknown>;

/**
 * El antes y el después de una edición parcial, **solo de los campos que realmente cambian**: lo que el cambio deja
 * igual no ensucia la bitácora. `patch` es lo que se pidió escribir; `current`, el registro como estaba.
 */
export function diffFields(
  current: object,
  patch: object,
): { before: Fields; after: Fields } {
  const old = current as Fields;
  const before: Fields = {};
  const after: Fields = {};
  for (const [key, value] of Object.entries(patch as Fields)) {
    if (value !== undefined && old[key] !== value) {
      before[key] = old[key];
      after[key] = value;
    }
  }
  return { before, after };
}
