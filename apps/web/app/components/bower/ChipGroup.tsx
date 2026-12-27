import { useId } from "react";

import { Chip } from "~/components/ui/Chip";

/**
 * Chip group for multi-select declarations (M2): attraction and questionnaire
 * values. Chips are the shared `ui/Chip` primitive — selected state is
 * olive-soft + olive border **plus a checkmark icon** and `aria-pressed`,
 * never colour alone (docs/design.md §3.4). When `max` is reached the
 * unselected chips disable — the selected ones stay clickable so a pick can
 * always be undone (spec §4.2: no dead ends).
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
  /** Localized server-side validation error for the whole pick set. */
  error?: string;
}

export function ChipGroup<T extends string>({
  options,
  selected,
  onToggle,
  max,
  label,
  error,
}: ChipGroupProps<T>) {
  const atCap = max !== undefined && selected.length >= max;
  const errorId = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <div
        role="group"
        aria-label={label}
        aria-describedby={error !== undefined ? errorId : undefined}
        className="flex flex-wrap gap-2"
      >
        {options.map((option) => {
          const isSelected = selected.includes(option.value);
          const disabled = !isSelected && atCap;
          return (
            <Chip
              key={option.value}
              selected={isSelected}
              disabled={disabled}
              onClick={() => onToggle(option.value)}
              className={disabled ? "cursor-not-allowed opacity-40" : undefined}
            >
              {option.label}
            </Chip>
          );
        })}
      </div>
      {error !== undefined ? (
        <p id={errorId} role="alert" className="text-small text-oxblood">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export default ChipGroup;