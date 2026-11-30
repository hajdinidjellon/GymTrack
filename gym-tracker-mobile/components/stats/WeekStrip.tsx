import React from 'react';
import { Pressable, View } from 'react-native';
import { border, colors } from '@/constants/theme';
import { formatDay } from '@/domain/format';
import type { MonthDay, WeekDay } from '@/domain/stats';
import { Text } from '@/components/ui/Text';
import { Check } from '@/components/ui/icons';
import { t, type TKey } from '@/i18n';

const DAY_KEYS: TKey[] = [
  'progress.stats.week.monday',
  'progress.stats.week.tuesday',
  'progress.stats.week.wednesday',
  'progress.stats.week.thursday',
  'progress.stats.week.friday',
  'progress.stats.week.saturday',
  'progress.stats.week.sunday',
];

interface Props {
  days: (WeekDay | MonthDay)[];
  /** A tap on a trained day: its sessions. */
  onPressDay?: (day: WeekDay) => void;
  /** Letters above the days: on the week, once at the top of the month. */
  letters?: boolean;
}

/** Monday to Sunday. A trained day is filled (`dayDone`), today too (`dayToday`), days ahead are dashed. */
export function WeekStrip({ days, onPressDay, letters = true }: Props) {
  const done = days.flatMap((d, i) => {
    const key = DAY_KEYS[i];
    return d.done && key && inMonth(d) ? [t(key)] : [];
  });
  return (
    <View
      accessible={!onPressDay}
      accessibilityLabel={
        done.length ? t('progress.stats.week.trained', { days: done.join(', ') }) : t('progress.stats.week.none')
      }
      style={{ flexDirection: 'row', justifyContent: 'space-between' }}
    >
      {days.map((d, i) => (
        <Day key={i} day={d} letter={letters} onPress={onPressDay && d.done ? () => onPressDay(d) : undefined} />
      ))}
    </View>
  );
}

const inMonth = (d: WeekDay | MonthDay) => !('inMonth' in d) || d.inMonth;

function Day({ day: d, letter, onPress }: { day: WeekDay | MonthDay; letter: boolean; onPress?: () => void }) {
  const circle = (
    <View
      style={{
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: d.done ? colors.dayDone : d.today ? colors.dayToday : 'transparent',
        borderWidth: d.today ? border.strong : d.done ? border.base : 2,
        borderColor: d.done || d.today ? colors.outlineStrong : colors.outlineSoft,
        borderStyle: d.done || d.today ? 'solid' : 'dashed',
      }}
    >
      {d.done ? (
        <Check size={18} color={colors.card} />
      ) : (
        <Text size={13} maxFontSizeMultiplier={1.3} weight="bold" color={d.today ? colors.onDayToday : colors.inkFaint}>
          {d.date.getDate()}
        </Text>
      )}
    </View>
  );
  return (
    // The days of the months around it, faded: the month stays readable
    <View style={{ alignItems: 'center', gap: 6, opacity: inMonth(d) ? 1 : 0.35 }}>
      {letter ? (
        <Text size={13} weight="bold" color={d.today ? colors.ink : colors.inkFaint}>
          {d.letter}
        </Text>
      ) : null}
      {onPress ? (
        <Pressable
          onPress={onPress}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={t('home.week.openDay', { day: formatDay(d.date) })}
          style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.92 : 1 }] })}
        >
          {circle}
        </Pressable>
      ) : (
        circle
      )}
    </View>
  );
}
