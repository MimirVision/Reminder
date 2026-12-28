import { useState } from 'react';
import { LayoutGrid } from 'lucide-react';
import { Dashboard } from '../components/home/Dashboard';
import { NotificationPrompt } from '../components/Notifications';
import { Page } from '../components/Shell';
import { useStore } from '../data/store';
import { normalizeLayout, WIDE_COLS } from '../lib/widgets';
import { ReviewPrompt } from './Review';
import { Button } from '../ui/button';

/** Home: a dashboard of widgets you arrange yourself. */
export function Home() {
  const [editing, setEditing] = useState(false);
  const { homeLayout, homeLayoutWide } = useStore().snap.workspace.settings;
  // The greeting says which day it is; without it, the bar does, like on every other page.
  const greeted = [normalizeLayout(homeLayout), normalizeLayout(homeLayoutWide, WIDE_COLS)].every((l) => l.some((w) => w.type === 'greeting'));
  return (
    <Page title="Home" hideTitle wide rest={greeted ? null : undefined} barActions={!editing && (
      <Button variant="ghost" onClick={() => setEditing(true)} title="Add, move and resize widgets" aria-label="Customize"><LayoutGrid /> <span className="hidden sm:inline">Customize</span></Button>
    )}>
      {(!greeted || editing) && <h1 className="sr-only">Home</h1>}
      {!editing && <NotificationPrompt />}
      {!editing && <ReviewPrompt />}
      <Dashboard editing={editing} setEditing={setEditing} />
    </Page>
  );
}
