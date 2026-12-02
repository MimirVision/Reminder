import { useState } from 'react';
import { Modal, ScrollView, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { placeLabel } from '../shared/lib/labels';
import { updatePlace } from './api';
import { useI18n } from './i18n';
import { font, useTheme } from './theme';
import type { Place } from './types';
import { Btn, Card, Field, Muted } from './ui';
import { PlaceSearch } from './WherePicker';

/** Rename a place (keeping its address and the to-dos kept there), move it to a new address, or make it quiet (no ping on arrival). */
export function PlaceEdit({ place, others, onClose, onSaved }: { place: Place; others: Place[]; onClose: () => void; onSaved: () => void }) {
  const th = useTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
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
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: th.bg }}>
        <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 24 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text accessibilityRole="header" style={{ flex: 1, color: th.ink, fontFamily: font.display, fontSize: 26 }}>{t('places.editTitle')}</Text>
            <Btn small label={t('common.close')} onPress={onClose} />
          </View>
          {err ? <Text style={{ color: th.danger, fontFamily: font.body }}>{err}</Text> : null}
          {fixed ? (
            <Card>
              <Text style={{ color: th.muted, fontSize: 14, fontFamily: font.semi }}>{t('places.name')}</Text>
              <Field value={name} maxLength={80} onChangeText={setName} accessibilityLabel={t('places.name')} autoCorrect={false} />
              <Muted>{t('places.renameHint')}</Muted>
              <Text style={{ color: th.muted, fontSize: 14, fontFamily: font.semi, marginTop: 6 }}>{t('places.address')}</Text>
              <Text style={{ color: th.ink, fontSize: 16, fontFamily: font.body }}>{loc ? t('places.locationChanged', { address: loc.address || `${loc.lat.toFixed(4)}, ${loc.lon.toFixed(4)}` }) : place.address || t('places.kindFixed')}</Text>
              {!moving ? <Btn small label={t('places.changeLocation')} onPress={() => setMoving(true)} /> : (
                <View style={{ gap: 8 }}>
                  <Muted>{t('places.movePick')}</Muted>
                  <PlaceSearch places={others} showSaved={false} onPick={(p) => { if (p.type === 'hit') { setLoc({ lat: p.hit.lat, lon: p.hit.lon, address: p.hit.address || p.hit.name }); setMoving(false); } }} />
                  <Btn small label={t('places.cancelMove')} onPress={() => { setMoving(false); setLoc(null); }} />
                </View>
              )}
            </Card>
          ) : <Muted>{placeLabel(place, t)}</Muted>}
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: th.ink, fontSize: 16, fontFamily: font.semi }}>{t('places.quiet')}</Text>
                <Muted>{t('places.quietHelp')}</Muted>
              </View>
              <Switch value={silent} onValueChange={setSilent} accessibilityLabel={t('places.quiet')} />
            </View>
          </Card>
          <Btn primary disabled={busy || !dirty} label={t('common.save')} onPress={() => void save()} />
        </ScrollView>
      </View>
    </Modal>
  );
}
