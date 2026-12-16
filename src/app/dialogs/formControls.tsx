import React, { useState, type FormEvent, type ReactNode } from 'react';
import type { Command } from '../../document/commands';
import { useAppStore } from '../store';

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="form-field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function TextInput({ label, value, onChange, required = false, type = 'text', placeholder }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  type?: 'text' | 'date';
  placeholder?: string;
}) {
  return <Field label={label}><input type={type} aria-label={label} value={value} required={required} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} /></Field>;
}

export function NumberInput({ label, value, onChange, min, max, step = 'any', required = true }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  min?: number;
  max?: number;
  step?: number | 'any';
  required?: boolean;
}) {
  return <Field label={label}><input type="number" aria-label={label} value={value} min={min} max={max} step={step} required={required} onChange={(e) => onChange(e.target.value)} /></Field>;
}

export function SelectInput({ label, value, onChange, options }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly { value: string; label: string }[] | readonly string[];
}) {
  return (
    <Field label={label}>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((option) => typeof option === 'string'
          ? <option key={option} value={option}>{option}</option>
          : <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </Field>
  );
}

export function CheckInput({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return <label className="form-check"><input type="checkbox" aria-label={label} checked={checked} onChange={(e) => onChange(e.target.checked)} /><span>{label}</span></label>;
}

export function FormButtons({ submitLabel, onCancel, disabled = false }: { submitLabel: string; onCancel: () => void; disabled?: boolean }) {
  return <div className="dialog-actions"><button type="button" onClick={onCancel}>Cancel</button><button className="primary-action" type="submit" disabled={disabled}>{submitLabel}</button></div>;
}

export function useCommandForm(onSuccess: () => void) {
  const dispatchCommand = useAppStore((state) => state.dispatchCommand);
  const [error, setError] = useState<string | null>(null);
  const submit = (command: Command): boolean => {
    const ok = dispatchCommand(command);
    if (!ok) {
      const status = useAppStore.getState().status;
      setError(status.replace(/^Error:\s*/, '').replace(/^Could not [^:]+:\s*/, ''));
      return false;
    }
    setError(null);
    onSuccess();
    return true;
  };
  const handleSubmit = (event: FormEvent, command: () => Command) => {
    event.preventDefault();
    try {
      submit(command());
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    }
  };
  return { error, setError, submit, handleSubmit };
}

export function requiredNumber(raw: string, label: string): number {
  const value = Number(raw);
  if (raw.trim() === '' || !Number.isFinite(value)) throw new Error(`${label} must be a finite number`);
  return value;
}

export function optionalNumber(raw: string, label: string): number | undefined {
  if (raw.trim() === '') return undefined;
  return requiredNumber(raw, label);
}

export function valueOf(values: Record<string, string | number | boolean | undefined> | undefined, key: string, fallback: string): string {
  const value = values?.[key];
  return value === undefined ? fallback : String(value);
}
