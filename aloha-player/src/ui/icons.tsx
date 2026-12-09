import { ICON_PATHS } from '../content/icons';

export interface IconProps {
  name: string;
  size?: number;
  className?: string;
  strokeWidth?: number;
}

/** Shared React icon renderer using the same path data as the injected overlay. */
export function Icon({ name, size = 18, className, strokeWidth = 1.7 }: IconProps) {
  const body = ICON_PATHS[name] ?? ICON_PATHS.play;
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      // Path data is a trusted, static constant defined in this extension.
      dangerouslySetInnerHTML={{ __html: body }}
    />
  );
}
