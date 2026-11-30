import React, { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { border, colors, space } from '@/constants/theme';
import { choosableDays, dayKey, equipmentShown, ruleFor, withOverride, type ExerciseDef } from '@/domain/programs';
import { useProfileStore } from '@/stores/profileStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { Screen } from '@/components/ui/Screen';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { BackButton } from '@/components/ui/BackButton';
import { StickerCard } from '@/components/ui/StickerCard';
import { PressableScale } from '@/components/ui/PressableScale';
import { RemoveButton } from '@/components/ui/RemoveButton';
import { useRemovalUndo } from '@/components/program/useRemovalUndo';
import { IndexBadge } from '@/components/ui/Chip';
import { Text } from '@/components/ui/Text';
import { DayExercisesEditor } from '@/components/program/DayExercisesEditor';
import { DayNameForm } from '@/components/program/DayNameForm';
import { checkDayName } from '@/domain/ownDays';
import { catalogDayName, dayName, exerciseName, t } from '@/i18n';
import { withDayNickname } from '@/domain/nicknames';
import { useLocale } from '@/hooks/useLocale';
import type { SplitId, UserProfile } from '@/types';

/** One session of the program: its exercises, their order, sets and reps. */
export default function DayScreen() {
  useLocale();
  const { name } = useLocalSearchParams<{ name: string }>();
  const profile = useProfileStore((s) => s.profile);
  const customDays = useSettingsStore((s) => s.settings.customDays);
  const own = useSettingsStore((s) => s.settings.customExercises);
  const ownDays = useSettingsStore((s) => s.settings.ownDays);
  const dayNicknames = useSettingsStore((s) => s.settings.dayNicknames);
  const supersets = useSettingsStore((s) => s.settings.supersets);
  const toggleSuperset = useSettingsStore((s) => s.toggleSuperset);
  const [dragging, setDragging] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const renameOwnDay = useSettingsStore((s) => s.renameOwnDay);
  const removeOwnDay = useSettingsStore((s) => s.removeOwnDay);
  const undo = useRemovalUndo();
  if (!profile) return null;

  // Une séance hors programme se règle aussi, sous son propre programme
  const day = choosableDays(profile.program.split, customDays, own, ownDays).find((d) => d.name === name);
  if (!day) {
    return (
      <Screen>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.sm }}>
          <BackButton />
          <Text size={20} style={{ flex: 1 }}>
            {t('program.day.notFound')}
          </Text>
        </View>
      </Screen>
    );
  }

  return (
    <Screen scroll scrollEnabled={!dragging} footer={undo.bar}>
      <ScreenHeader
        back
        eyebrow={t('program.days.title')}
        title={dayName(day.name)}
        subtitle={t('program.day.subtitle')}
      />
      {!day.own && renaming ? (
        <View style={{ marginBottom: space.md }}>
          <DayNameForm
            initial={dayName(day.name)}
            submitLabel={t('program.create.save')}
            hint={t('program.days.nicknameHint')}
            onCancel={() => setRenaming(false)}
            onSubmit={(typed) => {
              const others = choosableDays(profile.program.split, customDays, own, ownDays).map((d) => d.name);
              const next = withDayNickname(dayNicknames, day.name, typed, others);
              if ('error' in next) return next.error;
              useSettingsStore.getState().updateSettings({ dayNicknames: next.nicknames });
              setRenaming(false);
              return null;
            }}
          />
        </View>
      ) : !day.own ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg, marginBottom: space.md }}>
          <Link label={t('program.days.rename')} onPress={() => setRenaming(true)} />
          {dayNicknames[day.name] ? (
            <Link
              label={t('program.days.nicknameReset', { name: catalogDayName(day.name) })}
              onPress={() => {
                const { [day.name]: _gone, ...others } = dayNicknames;
                useSettingsStore.getState().updateSettings({ dayNicknames: others });
              }}
            />
          ) : null}
        </View>
      ) : day.own && renaming ? (
        <View style={{ marginBottom: space.md }}>
          <DayNameForm
            initial={day.name}
            submitLabel={t('program.create.save')}
            onCancel={() => setRenaming(false)}
            onSubmit={(typed) => {
              const checked = checkDayName(typed, day.split, useSettingsStore.getState().settings, day.name);
              if (typeof checked !== 'string') return checked.error;
              renameOwnDay(day.split, day.name, checked);
              // The fixed week follows the new name
              renameInWeek(profile, day.split, day.name, checked);
              setRenaming(false);
              router.setParams({ name: checked });
              return null;
            }}
          />
        </View>
      ) : day.own ? (
        <View style={{ flexDirection: 'row', gap: space.lg, marginBottom: space.md }}>
          <Link label={t('program.days.rename')} onPress={() => setRenaming(true)} />
          {/* Their own program keeps one session at least */}
          {day.split === 'custom' && (ownDays.custom?.length ?? 0) <= 1 ? null : (
            <Link
              label={t('program.days.remove')}
              onPress={() =>
                Alert.alert(
                  t('program.days.removeTitle', { name: day.name }),
                  profile.program.split === day.split && profile.program.schedule?.includes(day.name)
                    ? t('program.days.removeTextScheduled')
                    : t('program.days.removeText'),
                  [
                    { text: t('common.cancel'), style: 'cancel' },
                    {
                      text: t('program.days.removeConfirm'),
                      style: 'destructive',
                      onPress: () => {
                        removeOwnDay(day.split, day.name);
                        renameInWeek(profile, day.split, day.name, null);
                        router.back();
                      },
                    },
                  ],
                )
              }
            />
          )}
        </View>
      ) : null}
      <DayExercisesEditor
        split={day.split}
        day={day}
        items={day.exercises}
        keyOf={(def) => def.name}
        onDragChange={setDragging}
        onRemoved={undo.onRemoved}
        onEdited={undo.onEdited}
        renderRow={(def, i, remove) => {
          const key = dayKey(day.split, day.name);
          const next = day.exercises[i + 1];
          return (
            <ExerciseRow
              def={def}
              index={i}
              goal={profile.goal}
              onRemove={remove}
              next={next ? exerciseName(next.name) : undefined}
              linked={!!next && (supersets[key] ?? []).includes(def.name)}
              onLink={() => toggleSuperset(key, def.name)}
            />
          );
        }}
      />
    </Screen>
  );
}

function Link({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={8}>
      <Text size={15} weight="bold" style={{ textDecorationLine: 'underline' }}>
        {label}
      </Text>
    </Pressable>
  );
}

function ExerciseRow({
  def,
  index,
  goal,
  onRemove,
  next,
  linked,
  onLink,
}: {
  def: ExerciseDef;
  index: number;
  goal: Parameters<typeof ruleFor>[0];
  onRemove: () => void;
  /** The exercise after this one, shown: it can be chained with it as a superset. Last: none. */
  next?: string;
  linked: boolean;
  onLink: () => void;
}) {
  const override = useSettingsStore((s) => s.settings.ruleOverrides[def.name]);
  const rule = withOverride(ruleFor(goal, def, 0), override);
  const label = exerciseName(def.name);

  return (
    <PressableScale
      haptic="selection"
      onPress={() => router.push({ pathname: '/exercise/[name]', params: { name: def.name } })}
      accessibilityRole="button"
      accessibilityLabel={t('program.day.rowA11y', {
        name: label,
        sets: t('common.sets', { count: rule.sets }),
        min: rule.repMin,
        max: rule.repMax,
      })}
    >
      <StickerCard small style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <IndexBadge value={index + 1} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text size={16} weight="black" numberOfLines={1}>
            {label}
          </Text>
          <Text size={14} weight="semibold" color={colors.inkMuted} numberOfLines={1}>
            {t('program.day.rowDetail', {
              equipment: t(`program.equipment.${equipmentShown(def)}`),
              sets: rule.sets,
              min: rule.repMin,
              max: rule.repMax,
            })}
            {override ? t('program.day.custom') : ''}
          </Text>
        </View>
        {next ? (
          <Pressable
            onPress={onLink}
            accessibilityRole="switch"
            accessibilityState={{ checked: linked }}
            accessibilityLabel={t('program.day.linkA11y', { name: label, next })}
            hitSlop={6}
            style={({ pressed }) => ({
              height: 32,
              paddingHorizontal: 10,
              borderRadius: 16,
              borderWidth: border.base - 0.5,
              borderColor: linked ? colors.outlineStrong : colors.outlineSoft,
              borderStyle: linked ? 'solid' : 'dashed',
              backgroundColor: linked || pressed ? colors.coralSoft : 'transparent',
              alignItems: 'center',
              justifyContent: 'center',
            })}
          >
            <Text size={13} weight="black" color={linked ? colors.ink : colors.inkMuted}>
              {linked ? t('program.day.linked') : t('program.day.link')}
            </Text>
          </Pressable>
        ) : null}
        <RemoveButton onPress={onRemove} accessibilityLabel={t('program.day.remove', { name: label })} />
      </StickerCard>
    </PressableScale>
  );
}

/** The fixed week after a session of the program is renamed (`to`) or removed (null). */
function renameInWeek(profile: UserProfile, split: SplitId, from: string, to: string | null): void {
  const schedule = profile.program.schedule;
  if (profile.program.split !== split || !schedule?.includes(from)) return;
  const week = schedule.map((n) => (n === from ? to : n));
  // Its only training day gone: the sessions just follow each other
  const program = week.some(Boolean)
    ? { ...profile.program, schedule: week }
    : { split: profile.program.split, perWeek: profile.program.perWeek };
  void useProfileStore.getState().updateProfile({ program });
}
