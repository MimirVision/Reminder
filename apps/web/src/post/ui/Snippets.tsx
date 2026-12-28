import { useState } from 'react';
import type { State } from '../core/controller.ts';
import { SNIPPET_MAX, STARTER_SNIPPETS, readSnippets, type Snippet } from '../core/settings.ts';
import { go, useC } from './ctx.tsx';
import { Hint, Item, Page, Sheet } from './ui.tsx';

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
    <>
      <Page title="Quick replies" back="Settings" onBack={() => go({ name: 'settings', page: '' })}>
        <div className="card">
          {list.map((x, i) => <Item key={x.name} icon="bolt" label={x.name} sub={<span className="snip-t">{x.text}</span>} onClick={() => setEditing({ at: i, ...x })} />)}
          {list.length < SNIPPET_MAX && <Item icon="plus" label="Add a quick reply" end={null} onClick={() => setEditing({ at: -1, name: '', text: '' })} />}
          {list.length === 0 && <Item icon="refresh" label="Put the examples back" end={null} onClick={() => save(STARTER_SNIPPETS)} />}
        </div>
        <Hint short="Tap Quick reply while writing to put one in.">While you write a message, <b>Quick reply</b> next to Attach puts one of these in your text. They are kept on this device.</Hint>
      </Page>
      {editing && (
        <Sheet title={editing.at >= 0 ? 'Edit quick reply' : 'New quick reply'} onClose={() => setEditing(null)}>
          <div className="card">
            <label className="it snip-f">Name<input aria-label="Name" value={editing.name} maxLength={40} placeholder="Thanks" onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></label>
            <label className="it snip-f col">Text<textarea aria-label="Text" rows={4} value={editing.text} maxLength={2000} placeholder="Thank you, that helps." onChange={(e) => setEditing({ ...editing, text: e.target.value })} /></label>
          </div>
          <div className="btns">
            <button className="p" disabled={!editing.name.trim() || !editing.text.trim()} onClick={commit}>Save</button>
            {editing.at >= 0 && <button className="q" onClick={() => { save(list.filter((_, i) => i !== editing.at)); setEditing(null); }}>Delete</button>}
          </div>
        </Sheet>
      )}
    </>
  );
}
