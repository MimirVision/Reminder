import { ScrollView, Text, View } from 'react-native';
import { addDays, todayISO } from '../shared/lib/when';
import { useI18n } from './i18n';
import { font, useTheme } from './theme';
import type { Memory } from './types';

/** Four numbers at the top of the list: late, today, the next 7 days and everything open. Late turns red when there is any. */
export function StatStrip({ memories }: { memories: Memory[] }) {
  const th = useTheme();
  const { t } = useI18n();
  const today = todayISO();
  const week = addDays(today, 7);
  const open = memories.filter((m) => !m.pending);
  const stats = [
    { key: 'late', n: open.filter((m) => m.due_on && m.due_on < today).length, warn: true },
    { key: 'today', n: open.filter((m) => m.due_on === today).length },
    { key: 'next7', n: open.filter((m) => m.due_on && m.due_on > today && m.due_on <= week).length },
    { key: 'open', n: open.length },
  ] as const;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 2 }} style={{ flexGrow: 0 }}>
      {stats.map((s) => {
        const hot = 'warn' in s && s.n > 0;
        return (
          <View key={s.key} accessible accessibilityLabel={`${t(`cmd.stat.${s.key}` as 'cmd.stat.late')}: ${s.n}`}
            style={{ minWidth: 84, borderRadius: 16, paddingVertical: 8, paddingHorizontal: 14, backgroundColor: hot ? th.tint : th.card, borderWidth: 1, borderColor: hot ? th.accent : th.line }}>
            <Text style={{ color: hot ? th.tintInk : th.muted, fontSize: 12, fontFamily: font.semi }}>{t(`cmd.stat.${s.key}` as 'cmd.stat.late')}</Text>
            <Text style={{ color: hot ? th.tintInk : th.ink, fontSize: 24, lineHeight: 30, fontFamily: font.display }}>{s.n}</Text>
          </View>
        );
      })}
    </ScrollView>
  );
}
