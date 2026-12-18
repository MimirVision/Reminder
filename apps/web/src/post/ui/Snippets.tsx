import { useState } from 'react';
import type { State } from '../core/controller.ts';
import { SNIPPET_MAX, STARTER_SNIPPETS, readSnippets, type Snippet } from '../core/settings.ts';
import { go, useC } from './ctx.tsx';
import { Hint, Icon, Sheet } from './ui.tsx';

/** Short texts that go into a message with one tap: the answers you give again and again. */
export function Snippets({ s }: { s: State }) {
  const c = useC();
  const list = s.settings.snippets;
  const [editing, setEditing] = useState<{ at: number; name: string; text: string } | null>(null);
  const save = (next: Snippet[]) => c.setSettings({ snippets: readSnippets(next) });
  const commit = () => {
    if (!editing) return;
    const name = editing.name.trim(), text = editing.text.trim();
    if (!name || !text) return;
    const clash = list.some((x, i) => i !== editing.at && x.name.toLowerCase() === name.toLowerCase());
    if (clash) { c.toast('You already have a quick reply with that name.'); return; }
    const next = [...list];
    if (editing.at >= 0) next[editing.at] = { name, text }; else next.push({ name, text });
    save(next); setEditing(null);
  };
  return (
    <div className="pg">
      <div className="nav"><button className="back" onClick={() => go({ name: 'settings', page: '' })}><Icon n="back" />Settings</button></div>
      <div className="ttl"><h1 className="h1">Quick replies</h1></div>
      <div className="scroll">
        <div className="card">
          {list.map((x, i) => (
            <button key={x.name} className="it" onClick={() => setEditing({ at: i, ...x })}><span className="ico"><Icon n="reply" /></span><span className="rw">{x.name}<small className="snip-t">{x.text}</small></span><span className="v"><Icon n="chev" /></span></button>
          ))}
          {list.length < SNIPPET_MAX && <button className="it" onClick={() => setEditing({ at: -1, name: '', text: '' })}><span className="ico"><Icon n="plus" /></span>Add a quick reply</button>}
        </div>
        <Hint short="Tap Quick reply while writing to put one in.">While you write a message, <b>Quick reply</b> next to Attach files puts one of these in your text. They are kept on this phone.</Hint>
        {list.length === 0 && <div className="card"><button className="it" onClick={() => save(STARTER_SNIPPETS)}><span className="ico"><Icon n="refresh" /></span>Put the examples back</button></div>}
      </div>
      {editing && (
        <Sheet title={editing.at >= 0 ? 'Edit quick reply' : 'New quick reply'} onClose={() => setEditing(null)}>
          <div className="card">
            <label className="it snip-f">Name<input aria-label="Name" value={editing.name} maxLength={40} placeholder="Thanks" onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></label>
            <label className="it snip-f col">Text<textarea aria-label="Text" rows={4} value={editing.text} maxLength={2000} placeholder="Thank you, that helps." onChange={(e) => setEditing({ ...editing, text: e.target.value })} /></label>
          </div>
          <div className="btns" style={{ marginTop: 14 }}>
            <button className="p" disabled={!editing.name.trim() || !editing.text.trim()} onClick={commit}>Save</button>
            {editing.at >= 0 && <button className="q" onClick={() => { save(list.filter((_, i) => i !== editing.at)); setEditing(null); }}>Delete</button>}
          </div>
        </Sheet>
      )}
    </div>
  );
}
