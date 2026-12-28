import { Icon } from './ui.tsx';

// Picking several messages. The inbox, a folder and the results of a search say it in the same words, with the same buttons in the same places.

export interface PickAction {
  icon: string;
  /** The whole name, for a screen reader. */
  label: string;
  /** The word that is shown (the whole name when it is left out). */
  short?: string;
  onClick: () => void;
  off?: boolean;
  bad?: boolean;
}

/** The title of the list while picking. */
export const pickedTitle = (n: number) => (n ? `${n} selected` : 'Select');

/** At the right of the header while picking: all of them (or none again), and done. */
export function PickTools({ all, onAll, onDone }: { all: boolean; onAll: () => void; onDone: () => void }) {
  return (
    <>
      <button className="btn word" onClick={onAll}>{all ? 'Select none' : 'Select all'}</button>
      <button className="btn" aria-label="Done selecting" onClick={onDone}><Icon n="x" /></button>
    </>
  );
}

/** The bar under the list while picking: the main thing second, where it also is under an open message. Nothing can be tapped until something is picked (`n`). */
export function PickBar({ n, main, first, rest }: { n: number; main: PickAction | null; first?: PickAction; rest: PickAction[] }) {
  const small = (a: PickAction) => <button key={a.label} className={`ib${a.bad ? ' bad' : ''}`} aria-label={a.label} disabled={!n || a.off} onClick={a.onClick}><Icon n={a.icon} /><span className="lb">{a.short ?? a.label}</span></button>;
  return (
    <div className="bar sel" role="toolbar" aria-label="Actions for the selected messages">
      {first && small(first)}
      {main ? <button className="go" disabled={!n || main.off} onClick={main.onClick}><Icon n={main.icon} /><span>{main.label}</span></button> : <span className="go-gap" />}
      {rest.map(small)}
    </div>
  );
}
