interface CountryBadgeProps {
  code: string;
  active?: boolean;
}

export function CountryBadge({ code, active = false }: CountryBadgeProps) {
  const upper = code.toUpperCase().slice(0, 2);
  return (
    <span
      className="font-mono-num inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold tracking-wider"
      style={{
        backgroundColor: active
          ? 'var(--md-sys-color-tertiary-container)'
          : 'var(--md-sys-color-secondary-container)',
        color: active
          ? 'var(--md-sys-color-on-tertiary-container)'
          : 'var(--md-sys-color-on-secondary-container)',
      }}
      aria-hidden="true"
    >
      {upper}
    </span>
  );
}
