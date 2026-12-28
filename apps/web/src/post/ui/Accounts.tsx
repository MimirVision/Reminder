import { useState } from 'react';
import type { State } from '../core/controller.ts';
import { accountColour } from '../core/settings.ts';
import { Icon, Sheet } from './ui.tsx';
import { go, useC } from './ctx.tsx';

export function AccountsSheet({ s, onAdd, onClose }: { s: State; onAdd: (hint?: string) => void; onClose: () => void }) {
  const c = useC();
  const [removing, setRemoving] = useState<string | null>(null);
  const emails = s.accounts.map((a) => a.email);
  const pick = (email: string | null) => { c.setAccountFilter(email); onClose(); };
  return (
    <Sheet title="Accounts" onClose={onClose} action={<button onClick={() => { onClose(); go({ name: 'settings', page: '' }); }}>Settings</button>}>
      <div className="card">
        {s.accounts.length > 1 && <button className="it tall" onClick={() => pick(null)}><span className="dotc all"><Icon n="inbox" size={18} /></span><span className="rw"><b>All accounts</b><small>Mixed inbox, newest first</small></span>{s.accountFilter === null && <span className="v on"><Icon n="check" /></span>}</button>}
        {s.accounts.map((a) => (
          <div key={a.email}>
            <div className="it acct">
              <button className="it tall" onClick={() => (a.needsSignIn ? onAdd(a.email) : pick(a.email))}>
                <span className="dotc" style={{ background: accountColour(a.email, emails, s.settings.accountColours) }}>{a.label[0]}</span>
                <span className="rw"><b>{a.label}</b><small>{a.email}</small>{a.needsSignIn && <small className="bad">Sign in again to keep syncing</small>}</span>
                {s.accountFilter === a.email && <span className="v on"><Icon n="check" /></span>}
              </button>
              <button className="btn plain" aria-label={`Remove ${a.email}`} aria-expanded={removing === a.email} onClick={() => setRemoving(removing === a.email ? null : a.email)}><Icon n="more" /></button>
            </div>
            {removing === a.email && (
              <div className="it ask">
                <p>Stop using {a.email} in Post? Your mail stays in Outlook.</p>
                <button className="link" onClick={() => setRemoving(null)}>Cancel</button>
                <button className="link bad" onClick={() => { setRemoving(null); void c.removeAccount(a.email); }}>Remove</button>
              </div>
            )}
          </div>
        ))}
      </div>
      <button className="cta" onClick={() => onAdd()}><Icon n="plus" />Add account</button>
    </Sheet>
  );
}
