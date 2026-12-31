export type MoveDirection = -1 | 1;

/** A copy with one item swapped with its neighbour. */
export function moveItem<T>(items: readonly T[], index: number, direction: MoveDirection): T[] {
  const target = index + direction;
  const reordered = [...items];
  if (target < 0 || target >= items.length) return reordered;
  [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
  return reordered;
}

/**
 * Keep focus on the row that moved. At either end the pressed button is disabled and loses focus,
 * so this offers the way back.
 */
export function focusMoveButton(row: Element | undefined, direction: MoveDirection): void {
  const buttons = row?.querySelectorAll<HTMLButtonElement>("[data-move]");
  [...(buttons ?? [])]
    .sort(
      (a, b) =>
        Number(b.dataset.move === `${direction}`) - Number(a.dataset.move === `${direction}`)
    )
    .find((button) => !button.disabled)
    ?.focus();
}
