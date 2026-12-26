/**
 * Chip group for multi-select declarations (M2): attraction and questionnaire
 * values. Chips are buttons with `aria-pressed` (a toggle, not a link); when
 * `max` is reached the unselected chips disable — the selected ones stay
 * clickable so a pick can always be undone (spec §4.2: no dead ends).
 *
 * No ranking UI exists on purpose: picks are a set, order never matters.
 */

export interface ChipOption<T extends string> {
  value: T;
  label: string;
}

export interface ChipGroupProps<T extends string> {
  options: ChipOption<T>[];
  selected: T[];
  onToggle: (value: T) => void;
  /** Maximum number of picks; unselected chips disable at the cap. */
  max?: number;
  /** Accessible name for the group (also announced with the chips). */
  label: string;
}

export function ChipGroup<T extends string>({
  options,
  selected,
  onToggle,
  max,
  label,
}: ChipGroupProps<T>) {
  const atCap = max !== undefined && selected.length >= max;
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const isSelected = selected.includes(option.value);
        const disabled = !isSelected && atCap;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={isSelected}
            disabled={disabled}
            onClick={() => onToggle(option.value)}
            className={
              "rounded-full border px-3 py-1.5 text-sm transition-colors " +
              "focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-1 " +
              (isSelected
                ? "border-emerald-800 bg-emerald-800 text-white"
                : "border-stone-300 bg-white text-stone-700 hover:border-emerald-800 hover:text-emerald-900") +
              (disabled ? " cursor-not-allowed opacity-40" : "")
            }
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export default ChipGroup;