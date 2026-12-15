import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { addPlace, countOpenByPlace, deletePlace, listPlaces, updatePlaceCategory, updatePlaceRadius } from '../lib/api';
import { PlaceEditSheet } from './PlaceEditSheet';
import { isChain } from '../lib/chain';
import { CATEGORIES, categoryName, placeLabel, shopName } from '../lib/labels';
import { findExistingPlace, directionsUrl, categoryFromName } from '../lib/placeSearch';
import type { Household, Place } from '../lib/types';
import { useI18n } from '../i18n';
import { Icon } from './icons';
import { PlaceSearchBox, type Pick } from './PlaceSearchBox';
import { useToast } from './Toast';
import { buildPins } from '../lib/pins';
import { useHere } from '../lib/useHere';
import { useMedia, WIDE_QUERY } from '../lib/useMedia';
import { useTheme } from '../theme';

const TodoMap = lazy(() => import('./TodoMap'));

const RADII = [100, 150, 250, 500, 1000];

export function Places({ household }: { household: Household }) {
  const { t, tn } = useI18n();
  const toast = useToast();
  const [places, setPlaces] = useState<Place[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const wide = useMedia(WIDE_QUERY);
  const { resolved } = useTheme();
  const { here, locate } = useHere(wide);
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<Place | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const pins = useMemo(() => buildPins(places, new Map(), {}, (p) => placeLabel(p, t)), [places, t]);
  const [key, setKey] = useState(0); // remounts the search box after adding, so it is empty again

  const load = useCallback(async () => {
    try { setPlaces(await listPlaces(household.id)); setCounts(await countOpenByPlace(household.id).catch(() => ({}))); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  }, [household.id]);
  useEffect(() => { void load(); }, [load]);

  async function run(fn: () => Promise<void>) {
    try { setErr(null); await fn(); await load(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  }

  const add = (p: Pick) => void run(async () => {
    if (p.type === 'saved') return;
    if (p.type === 'kind') {
      const name = categoryName(p.category, t);
      await addPlace({ household_id: household.id, name, kind: 'category', category: p.category, lat: null, lon: null, radius_m: 150 });
      toast({ text: t('places.saved', { name }) });
    } else {
      if (findExistingPlace(places, p.hit)) return;
      await addPlace({
        household_id: household.id, name: p.hit.name, kind: 'fixed', category: p.hit.category ?? categoryFromName(p.hit.name),
        lat: p.hit.lat, lon: p.hit.lon, radius_m: p.hit.isAddress ? 150 : 200, address: p.hit.address || null,
      });
      toast({ text: t('places.saved', { name: p.hit.name }) });
    }
    setKey((k) => k + 1);
  });

  return (
    <main className="page places-page">
      <h1>{t('places.title')}</h1>
      <span className="muted">{t('places.intro')}</span>
      {err && <p className="error" role="alert">{err}</p>}

      <div className="places-body"><div className="places-left">
      <div className="label">{t('places.addSpecific')}</div>
      <div className="card">
        <span className="muted">{t('places.addHelp')}</span>
        <PlaceSearchBox allowChain key={key} places={places} showSaved={false} onPick={add} />
      </div>

      {places.length === 0 && <p className="muted">{t('places.empty')}</p>}
      <div className="cards-grid">
      {places.map((p) => (
        <div className={`card place${selected === p.id ? ' sel' : ''}`} key={p.id} onClick={() => setSelected(p.id)}>
          <div className="row spread">
            <div className="rt">
              <strong><Icon name={p.kind === 'category' ? 'store' : 'pin'} size={16} /> {placeLabel(p, t)}{p.silent && <span className="chip plain quiet-tag">{t('places.quietTag')}</span>}</strong>
              <span className="muted">{[p.address ?? (p.kind === 'category' ? (isChain(p.category) ? t('chain.sub') : t('places.kindCategory')) : t('places.kindFixed')), counts[p.id] ? tn('places.openTodos', counts[p.id]) : ''].filter(Boolean).join(' · ')}</span>
            </div>
            {p.lat != null && p.lon != null && <a className="btn small" href={directionsUrl({ lat: p.lat, lon: p.lon })} target="_blank" rel="noreferrer"><Icon name="navigate" size={14} />{t('where.directions')}</a>}
          </div>
          <div className="row">
            <label className="muted">{t('places.distance')}{' '}
              <select value={p.radius_m} onChange={(e) => void run(() => updatePlaceRadius(p.id, Number(e.target.value)))}>
                {[...new Set([...RADII, p.radius_m])].sort((a, b) => a - b).map((r) => <option key={r} value={r}>{t('places.meters', { n: r })}</option>)}
              </select>
            </label>
            {p.kind === 'fixed' && (
              <label className="muted">{t('places.kindOfShop')}{' '}
                <select value={p.category ?? ''} onChange={(e) => void run(() => updatePlaceCategory(p.id, e.target.value || null))}>
                  <option value="">{t('common.none')}</option>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{shopName(c, t)}</option>)}
                </select>
              </label>
            )}
            <button className="btn small" onClick={(e) => { e.stopPropagation(); setEditing(p); }}><Icon name="edit" size={14} />{t('places.edit')}</button>
            <button className="btn small danger" onClick={() => confirm(counts[p.id] ? t('places.confirmDeleteN', { name: placeLabel(p, t), n: counts[p.id] }) : t('places.confirmDelete', { name: placeLabel(p, t) })) && void run(() => deletePlace(p.id))}>{t('common.delete')}</button>
          </div>
        </div>
      ))}
      </div>
      </div>
      {editing && <PlaceEditSheet place={editing} others={places.filter((x) => x.id !== editing.id)} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); toast({ text: t('places.saved2') }); void load(); }} />}
      {wide && (
        <div className="places-map">
          <Suspense fallback={<div className="map" />}>
            <TodoMap pins={pins} here={here} selectedKey={selected} resolved={resolved} bottomInset={0} onSelect={(pin) => setSelected(pin.placeId)} onLocate={locate} onAdd={() => document.querySelector<HTMLInputElement>('.places-page input[type=search]')?.focus()} />
          </Suspense>
        </div>
      )}
      </div>
    </main>
  );
}
