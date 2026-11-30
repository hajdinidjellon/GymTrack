import React, { useMemo, useReducer } from 'react';
import { PanResponder, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { colors, space } from '@/constants/theme';
import { formatMonth, formatShortDay } from '@/domain/format';
import { monthWeeks, sessionsInWeek, weekDays, type WeekDay } from '@/domain/stats';
import { Text } from '@/components/ui/Text';
import { Chip } from '@/components/ui/Chip';
import { ChevronLeft, ChevronRight } from '@/components/ui/icons';
import { WeekStrip } from './WeekStrip';
import { t } from '@/i18n';
import type { Workout } from '@/types';

/** How far back the arrows go: two years of weeks, two years of months. */
const MAX_WEEKS_BACK = 104;
const MAX_MONTHS_BACK = 24;
/** A horizontal swipe longer than this turns the page. */
const SWIPE = 40;

interface Page {
  month: boolean;
  weeksBack: number;
  monthsBack: number;
}

/** The arrows and the swipe turn the page shown: weeks, or months. */
function turn(page: Page, action: 'older' | 'newer' | 'toggle'): Page {
  if (action === 'toggle') return { ...page, month: !page.month };
  const step = action === 'older' ? 1 : -1;
  const clamp = (n: number, max: number) => Math.min(max, Math.max(0, n + step));
  return page.month
    ? { ...page, monthsBack: clamp(page.monthsBack, MAX_MONTHS_BACK) }
    : { ...page, weeksBack: clamp(page.weeksBack, MAX_WEEKS_BACK) };
}

/** One trained day: its session, or every session when there were several. */
export function openDay(day: WeekDay): void {
  const [only, ...more] = day.workoutIds;
  if (only && more.length === 0) router.push({ pathname: '/history/[id]', params: { id: only } });
  else if (only) router.push('/history');
}

/**
 * "Cette semaine" on the home screen: the week, the weeks before it with the
 * arrows or a swipe, or the whole month. A trained day opens its session.
 */
export function WeekCalendar({
  workouts,
  perWeek,
  now = new Date(),
}: {
  workouts: Workout[];
  perWeek: number;
  now?: Date;
}) {
  // One state, one dispatch: the swipe's handlers, made once, never read a stale page
  const [{ month, weeksBack, monthsBack }, dispatch] = useReducer(turn, { month: false, weeksBack: 0, monthsBack: 0 });
  const back = month ? monthsBack : weeksBack;
  const max = month ? MAX_MONTHS_BACK : MAX_WEEKS_BACK;
  const swipe = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 20 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
        // Swipe to the right: the week before, like turning back a page
        onPanResponderRelease: (_, g) => {
          if (g.dx > SWIPE) dispatch('older');
          else if (g.dx < -SWIPE) dispatch('newer');
        },
      }),
    [],
  );

  const week = weekDays(workouts, now, weeksBack);
  const count = sessionsInWeek(workouts, now, weeksBack);
  const left = Math.max(0, perWeek - count);
  const label = month
    ? formatMonth(new Date(now.getFullYear(), now.getMonth() - monthsBack, 1))
    : weeksBack === 0
      ? t('home.week.title')
      : weeksBack === 1
        ? t('home.week.last')
        : t('home.week.of', { day: formatShortDay(week[0]!.date) });
  const summary =
    weeksBack === 0
      ? left === 0
        ? t('home.week.reached')
        : t('home.week.left', { count: left })
      : t('home.week.pastCount', { count });

  return (
    <View style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Arrow
          dir="back"
          disabled={back >= max}
          a11y={t(month ? 'home.week.prevMonthA11y' : 'home.week.prevA11y')}
          onPress={() => dispatch('older')}
        />
        <Text size={17} weight="black" align="center" numberOfLines={1} style={{ flex: 1 }} accessibilityRole="header">
          {label}
        </Text>
        <Arrow
          dir="next"
          disabled={back === 0}
          a11y={t(month ? 'home.week.nextMonthA11y' : 'home.week.nextA11y')}
          onPress={() => dispatch('newer')}
        />
      </View>

      {month ? null : (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm }}>
          <Text size={15} weight="bold" style={{ flex: 1 }}>
            {summary}
          </Text>
          <Chip tone={count >= perWeek ? 'success' : 'neutral'} label={`${count}/${perWeek}`} />
        </View>
      )}

      <View {...swipe.panHandlers} testID="calendar-days" style={{ gap: space.sm }}>
        {month ? (
          monthWeeks(workouts, now, monthsBack).map((days, i) => (
            <WeekStrip key={i} days={days} letters={i === 0} onPressDay={openDay} />
          ))
        ) : (
          <WeekStrip days={week} onPressDay={openDay} />
        )}
      </View>

      <Pressable
        onPress={() => dispatch('toggle')}
        accessibilityRole="button"
        hitSlop={8}
        style={{ alignSelf: 'center' }}
      >
        <Text size={14} weight="bold" color={colors.inkMuted} style={{ textDecorationLine: 'underline' }}>
          {month ? t('home.week.showWeek') : t('home.week.showMonth')}
        </Text>
      </Pressable>
    </View>
  );
}

function Arrow({
  dir,
  disabled,
  a11y,
  onPress,
}: {
  dir: 'back' | 'next';
  disabled: boolean;
  a11y: string;
  onPress: () => void;
}) {
  const Icon = dir === 'back' ? ChevronLeft : ChevronRight;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ disabled }}
      hitSlop={8}
      style={({ pressed }) => ({
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.25 : 1,
        backgroundColor: pressed ? colors.inset : 'transparent',
      })}
    >
      <Icon size={22} />
    </Pressable>
  );
}
