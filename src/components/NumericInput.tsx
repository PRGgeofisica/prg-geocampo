import React, { useEffect, useState } from 'react';

interface NumericInputProps {
  value: number | undefined;
  onChange: (val: number | undefined) => void;
  min?: number;
  max?: number;
  step?: string | number;
  placeholder?: string;
  className?: string;
  allowEmpty?: boolean;
  allowNegative?: boolean;
}

/**
 * Ergonomic mobile numeric input:
 * - Allows completely clearing the field while typing without snapping back to "0"
 * - Supports typing decimals ("1.5", ".5") and negative values ("-12.3") smoothly
 */
export const NumericInput: React.FC<NumericInputProps> = ({
  value,
  onChange,
  min,
  max,
  step,
  placeholder,
  className = '',
  allowEmpty = true,
  allowNegative = false,
}) => {
  const formatVal = (v: number | undefined) => (v === undefined || Number.isNaN(v) ? '' : String(v));
  const [text, setText] = useState<string>(() => formatVal(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setText(formatVal(value));
    }
  }, [value, focused]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(',', '.');
    const regex = allowNegative ? /^-?\d*\.?\d*$/ : /^\d*\.?\d*$/;
    if (raw !== '' && !regex.test(raw)) return;

    setText(raw);

    if (raw === '' || raw === '-' || raw === '.' || raw === '-.') {
      if (allowEmpty) onChange(undefined);
      return;
    }

    const parsed = Number(raw);
    if (Number.isFinite(parsed)) {
      onChange(parsed);
    }
  };

  const handleBlur = () => {
    setFocused(false);
    if (text.trim() === '' || text === '-' || text === '.' || text === '-.') {
      setText('');
      if (allowEmpty) {
        onChange(undefined);
      } else {
        const clamped = min !== undefined ? min : 0;
        setText(String(clamped));
        onChange(clamped);
      }
      return;
    }

    let parsed = Number(text);
    if (!Number.isFinite(parsed)) {
      setText(formatVal(value));
      return;
    }
    if (min !== undefined && parsed < min) parsed = min;
    if (max !== undefined && parsed > max) parsed = max;
    setText(String(parsed));
    onChange(parsed);
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      data-step={step}
      value={text}
      onFocus={() => setFocused(true)}
      onChange={handleChange}
      onBlur={handleBlur}
      placeholder={placeholder}
      className={className}
    />
  );
};
