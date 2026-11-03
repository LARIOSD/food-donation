export function missingIngredients(names: readonly string[]): string {
  return `Falta: ${names.join(', ')}`;
}
