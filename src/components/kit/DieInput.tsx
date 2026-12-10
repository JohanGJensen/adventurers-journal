import { useState, type ReactNode } from 'react';

/**
 * A die rolled at the table, typed in: the face (1..sides), then the action. Only a face the die can show is accepted;
 * Enter submits. The app never rolls: this is how a physical roll reaches the sheet.
 */
export function DieInput({
  id,
  sides,
  label,
  action,
  onRoll,
  disabled = false,
  hint,
  className = '',
}: {
  id: string;
  sides: number;
  label: ReactNode;
  action: string;
  onRoll: (face: number) => void;
  disabled?: boolean;
  /** shown between the field and the button, e.g. "+2 CON" */
  hint?: ReactNode;
  className?: string;
}) {
  const [value, setValue] = useState('');
  const face = Number(value);
  const valid = value !== '' && Number.isInteger(face) && face >= 1 && face <= sides;
  const submit = () => {
    if (!valid || disabled) return;
    onRoll(face);
    setValue('');
  };
  return (
    <span className={`k-die-input ${className}`}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="number"
        min="1"
        max={sides}
        inputMode="numeric"
        placeholder={`d${sides}`}
        title={`The face you rolled (1–${sides})`}
        aria-invalid={value !== '' && !valid}
        value={value}
        disabled={disabled}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') submit();
        }}
      />
      {hint && <small>{hint}</small>}
      <button className="btn ghost small" disabled={disabled || !valid} onClick={submit}>
        {action}
      </button>
    </span>
  );
}
