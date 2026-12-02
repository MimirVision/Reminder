import { useState } from 'react';
import { useI18n } from '../i18n';
import { updatePlace } from '../lib/api';
import { placeLabel } from '../lib/labels';
import type { Place } from '../lib/types';
import { Icon } from './icons';
import { PlaceSearchBox } from './PlaceSearchBox';
import { Sheet } from './Sheet';

/** Rename a place (keeping its address and the to-dos kept there), move it to a new address, or make it quiet (no ping on arrival). */
export function PlaceEditSheet({ place, others, onClose, onSaved }: { place: Place; others: Place[]; onClose: () => void; onSaved: () => void }) {
  const { t } = useI18n();
  const fixed = place.kind === 'fixed';
  const [name, setName] = useState(place.name);
  const [silent, setSilent] = useState(!!place.silent);
  const [moving, setMoving] = useState(false);
  const [loc, setLoc] = useState<{ lat: number; lon: number; address: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const dirty = (fixed && name.trim() !== place.name) || silent !== !!place.silent || !!loc;
  async function save() {
    if (fixed && !name.trim()) { setErr(t('places.nameNeeded')); return; }
    setBusy(true); setErr(null);
    try {
      await updatePlace(place.id, { ...(fixed && name.trim() !== place.name ? { name: name.trim() } : {}), ...(silent !== !!place.silent ? { silent } : {}), ...(loc ? { lat: loc.lat, lon: loc.lon, address: loc.address || null } : {}) });
      onSaved();
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); setBusy(false); }
  }

  return (
    <Sheet label={t('places.editTitle')} onClose={onClose} tall>
      <div className="row spread"><h2>{t('places.editTitle')}</h2><button type="button" className="btn small icon" onClick={onClose} aria-label={t('common.close')}><Icon name="x" size={16} /></button></div>
      {err && <p className="error" role="alert">{err}</p>}
      {fixed ? (
        <>
          <label className="field"><span>{t('places.name')}</span>
            <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} autoComplete="off" /></label>
          <span className="muted">{t('places.renameHint')}</span>
          <div className="field"><span>{t('places.address')}</span>
            <span>{loc ? t('places.locationChanged', { address: loc.address || `${loc.lat.toFixed(4)}, ${loc.lon.toFixed(4)}` }) : place.address || t('places.kindFixed')}</span>
          </div>
          {!moving ? (
            <button type="button" className="btn small" onClick={() => setMoving(true)}><Icon name="pin" size={15} /> {t('places.changeLocation')}</button>
          ) : (
            <div className="field">
              <span className="muted">{t('places.movePick')}</span>
              <PlaceSearchBox places={others} showSaved={false} autoFocus idle={null}
                onPick={(p) => { if (p.type === 'hit') { setLoc({ lat: p.hit.lat, lon: p.hit.lon, address: p.hit.address || p.hit.name }); setMoving(false); } }} />
              <button type="button" className="link" onClick={() => { setMoving(false); setLoc(null); }}>{t('places.cancelMove')}</button>
            </div>
          )}
        </>
      ) : <p className="muted">{placeLabel(place, t)}</p>}
      <label className="row checkrow">
        <input type="checkbox" checked={silent} onChange={(e) => setSilent(e.target.checked)} />
        <span><strong>{t('places.quiet')}</strong><br /><span className="muted">{t('places.quietHelp')}</span></span>
      </label>
      <div className="row">
        <button type="button" className="btn" onClick={onClose}>{t('common.cancel')}</button>
        <button type="button" className="btn primary" disabled={busy || !dirty} onClick={() => void save()}>{t('common.save')}</button>
      </div>
    </Sheet>
  );
}
