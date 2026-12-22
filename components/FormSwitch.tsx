import React from 'react';

interface FormSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}

/** The existing Todolnik compact switch, using theme tokens. */
export default function FormSwitch({ checked, onChange, label }: FormSwitchProps) {
  return (
    <button type="button" role="switch" aria-label={label} aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-light dark:focus-visible:outline-primary-dark ${checked ? 'bg-primary-light dark:bg-primary-dark' : 'bg-surface-variant-light dark:bg-surface-variant-dark'}`}
      style={{ WebkitTapHighlightColor: 'transparent' }}>
      <span className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform duration-200 ${checked ? 'translate-x-5 dark:bg-on-primary-dark' : 'translate-x-1 dark:bg-on-surface-variant-dark'}`} />
    </button>
  );
}
