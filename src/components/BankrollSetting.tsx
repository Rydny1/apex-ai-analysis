'use client';

// Admin-only field on the Run page: the bankroll every stake is shown against.
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function BankrollSetting({ initial }: { initial: number }) {
  const router = useRouter();
  const [value, setValue] = useState(String(initial));
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [message, setMessage] = useState('');

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setState('saving');
    try {
      const res = await fetch('/api/settings/bankroll', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bankroll: value }) });
      const body = (await res.json()) as { bankroll?: number; error?: string };
      if (!res.ok || body.bankroll === undefined) throw new Error(body.error ?? 'Could not save.');
      setValue(String(body.bankroll));
      setState('saved');
      setMessage('Saved.');
      router.refresh();
    } catch (err) {
      setState('error');
      setMessage(err instanceof Error ? err.message : 'Could not save.');
    }
  }

  return (
    <form onSubmit={save} className="mt-6 flex flex-wrap items-end gap-3 rounded-lg border border-hair bg-elevated px-5 py-4">
      <div>
        <label htmlFor="bankroll" className="block text-[11px] uppercase tracking-wide text-ink-muted">
          Bankroll (€)
        </label>
        <input
          id="bankroll"
          inputMode="decimal"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setState('idle');
          }}
          className="tabular mt-1 min-h-[44px] w-40 rounded-lg border border-hair bg-inset px-3 font-mono text-[15px] text-ink"
        />
      </div>
      <button type="submit" disabled={state === 'saving'} className="min-h-[44px] rounded-lg bg-accent px-4 text-[13px] font-medium text-canvas disabled:opacity-60">
        {state === 'saving' ? 'Saving' : 'Save'}
      </button>
      <p role="status" className={`text-[12px] ${state === 'error' ? 'text-loss' : 'text-ink-muted'}`}>
        {message || 'Every stake is shown as money and % of this amount, for example €10 (2%).'}
      </p>
    </form>
  );
}
