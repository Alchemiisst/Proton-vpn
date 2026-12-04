import { Lock, Shield, ShieldAlert, ShieldCheck, ShieldOff } from 'lucide-react';
import type { VpnStatus } from '../../shared/types';

interface ScallopShieldProps {
  status: VpnStatus;
  size?: number;
}

/**
 * Material 3 Expressive 8-scallop organic cookie/clover shape container
 * that signals VPN tunnel state through shape, tonal role, and subtle motion.
 */
export function ScallopShield({ status, size = 76 }: ScallopShieldProps) {
  const palette =
    status === 'connected'
      ? {
          bg: 'var(--md-sys-color-tertiary-container)',
          fg: 'var(--md-sys-color-tertiary)',
          ring: 'var(--md-sys-color-tertiary)',
        }
      : status === 'kill_switch' || status === 'error'
        ? {
            bg: 'var(--md-sys-color-error-container)',
            fg: 'var(--md-sys-color-error)',
            ring: 'var(--md-sys-color-error)',
          }
        : status === 'connecting'
          ? {
              bg: 'var(--md-sys-color-primary-container)',
              fg: 'var(--md-sys-color-primary)',
              ring: 'var(--md-sys-color-primary)',
            }
          : {
              bg: 'var(--md-sys-color-surface-container-highest)',
              fg: 'var(--md-sys-color-on-surface-variant)',
              ring: 'var(--md-sys-color-outline)',
            };

  const Icon =
    status === 'connected'
      ? ShieldCheck
      : status === 'kill_switch'
        ? ShieldAlert
        : status === 'error'
          ? ShieldOff
          : status === 'connecting'
            ? Lock
            : Shield;

  return (
    <div
      className="relative flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 100 100"
        width={size}
        height={size}
        className={status === 'connecting' ? 'm3e-scallop-connecting' : ''}
        style={{
          color: palette.bg,
          transition: 'color var(--md-sys-motion-effects-fast)',
        }}
      >
        {/* Material 3 Expressive 8-lobe soft-cookie polygon */}
        <path
          fill="currentColor"
          stroke={palette.ring}
          strokeOpacity="0.32"
          strokeWidth="2"
          d="M50 4 C58 4 61 11 68 14 C75 17 83 14 88 20 C93 26 88 34 91 41 C94 48 96 52 93 59 C90 66 93 74 88 80 C83 86 75 83 68 86 C61 89 58 96 50 96 C42 96 39 89 32 86 C25 83 17 86 12 80 C7 74 12 66 9 59 C6 52 4 48 7 41 C10 34 7 26 12 20 C17 14 25 17 32 14 C39 11 42 4 50 4 Z"
        />
      </svg>
      <div
        className="absolute inset-0 flex items-center justify-center"
        style={{
          color: palette.fg,
          transition: 'color var(--md-sys-motion-effects-fast)',
        }}
      >
        <Icon size={Math.round(size * 0.42)} strokeWidth={2.2} />
      </div>
    </div>
  );
}
