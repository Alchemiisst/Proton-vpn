import { Check, Minus } from 'lucide-react';

interface M3ESwitchProps {
  id?: string;
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange: (next: boolean) => void;
}

export function M3ESwitch({ id, checked, disabled = false, label, onChange }: M3ESwitchProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="m3e-interactive relative inline-flex h-8 w-[52px] shrink-0 items-center rounded-full border-2 p-0.5 disabled:cursor-not-allowed disabled:opacity-45"
      style={{
        backgroundColor: checked
          ? 'var(--md-sys-color-primary)'
          : 'var(--md-sys-color-surface-container-highest)',
        borderColor: checked
          ? 'var(--md-sys-color-primary)'
          : 'var(--md-sys-color-outline)',
      }}
    >
      <span
        className="flex items-center justify-center rounded-full shadow-sm"
        style={{
          width: checked ? '24px' : '18px',
          height: checked ? '24px' : '18px',
          transform: checked ? 'translateX(20px)' : 'translateX(2px)',
          backgroundColor: checked
            ? 'var(--md-sys-color-on-primary)'
            : 'var(--md-sys-color-outline)',
          color: checked
            ? 'var(--md-sys-color-primary)'
            : 'var(--md-sys-color-surface-container-highest)',
          transition:
            'transform var(--md-sys-motion-spatial-fast), width var(--md-sys-motion-spatial-fast), height var(--md-sys-motion-spatial-fast), background-color var(--md-sys-motion-effects-fast)',
        }}
      >
        {checked ? <Check size={14} strokeWidth={3} /> : <Minus size={11} strokeWidth={2.5} />}
      </span>
    </button>
  );
}
