// Tier pill: small and quiet, not shouting - 10px uppercase. Accent is a
// single-hue constraint app-wide, so tiers are told apart by weight, not by
// introducing new hues: T0 gets the full accent fill, T1 an accent outline
// only, T2 the muted amber warning token, LEAN plain muted ink. NO-PICK gets
// no color at all.
const TIER_STYLES: Record<string, string> = {
  EDGE: 'bg-accent/10 text-accent border border-accent/30',
  INFO: 'text-ink-muted border border-hair',
  T1: 'bg-tier1/10 text-tier1 border border-tier1/30',
  T2: 'border border-strong text-ink-secondary',
  TRACKED: 'text-ink-muted',
  T0: 'bg-accent/10 text-accent',
  LEAN: 'bg-hair text-ink-muted',
  'NO-PICK': 'text-ink-muted',
};

export function TierBadge({ tier }: { tier: string }) {
  return (
    <span
      className={`inline-block rounded text-[11px] font-medium uppercase tracking-wide ${TIER_STYLES[tier] ?? 'text-ink-faint'}`}
      style={{ padding: '2px 8px' }}
    >
      {tier}
    </span>
  );
}
