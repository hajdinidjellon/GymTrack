import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Input } from '@/components/ui/Input';
import * as Haptics from 'expo-haptics';
import { border, colors, fonts, radius, space } from '@/constants/theme';
import {
  makeCustomExercise,
  MUSCLE_CHOICES,
  MUSCLE_LABELS,
  NAME_MAX,
  regionsOf,
  type ExerciseDef,
} from '@/domain/programs';
import { SETTINGS_LIMITS } from '@/domain/schemas';
import { useSettingsStore } from '@/stores/settingsStore';
import type { CustomExercise, Equipment, ExerciseCategory, MuscleGroup, MuscleRegion } from '@/types';
import { Text } from '@/components/ui/Text';
import { StickerButton } from '@/components/ui/StickerButton';
import { buzz } from '@/components/ui/PressableScale';
import { t } from '@/i18n';

const EQUIPMENTS: Equipment[] = ['barbell', 'dumbbell', 'machine', 'bodyweight'];

interface Props {
  /** Pre-selected muscle, e.g. the one of the exercise being swapped. */
  muscle?: MuscleGroup;
  /** Pre-selected part of it: the picker's tab (haut des pecs…). */
  region?: MuscleRegion;
  /** What was typed in the search. */
  initialName?: string;
  /** An own exercise to change instead of creating one. */
  editing?: CustomExercise;
  onCreated: (def: ExerciseDef) => void;
  onCancel: () => void;
}

/** One muscle: an isolation exercise; more: a big movement, with a longer rest. */
const categoryOf = (also: readonly MuscleGroup[]): ExerciseCategory => (also.length > 0 ? 'compound' : 'isolation');

/** Name, parts of the body, equipment: a new exercise the app then treats like the others. */
export function CreateExerciseForm({
  muscle: initialMuscle,
  region: initialRegion,
  initialName = '',
  editing,
  onCreated,
  onCancel,
}: Props) {
  const own = useSettingsStore((s) => s.settings.customExercises);
  const addCustomExercise = useSettingsStore((s) => s.addCustomExercise);
  const updateCustomExercise = useSettingsStore((s) => s.updateCustomExercise);
  const [name, setName] = useState(editing?.name ?? initialName);
  const startMuscle = editing?.muscleGroups[0] ?? initialMuscle;
  const [muscle, setMuscle] = useState<MuscleGroup>(startMuscle && startMuscle !== 'arms' ? startMuscle : 'chest');
  const [also, setAlso] = useState<MuscleGroup[]>(editing?.muscleGroups.slice(1) ?? []);
  const [region, setRegion] = useState<MuscleRegion | 'none'>((editing ? editing.region : initialRegion) ?? 'none');
  const regions = regionsOf(muscle);
  const [equipment, setEquipment] = useState<Equipment>(editing?.equipment ?? 'machine');
  // Several muscles: a big movement (longer rest). An exercise being changed keeps its own until its muscles change
  const [musclesTouched, setMusclesTouched] = useState(false);
  const [counted, setCounted] = useState<'reps' | 'seconds'>(editing?.timed ? 'seconds' : 'reps');
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    if (!editing && own.length >= SETTINGS_LIMITS.customExercises) {
      setError(t('program.create.full', { max: SETTINGS_LIMITS.customExercises }));
      return;
    }
    // Changing it: its own name (and old names) are not "taken"
    const others = editing ? own.filter((e) => e.name !== editing.name) : own;
    const result = makeCustomExercise(
      {
        name,
        equipment,
        category: editing && !musclesTouched ? editing.category : categoryOf(also),
        muscle,
        also,
        region: region === 'none' ? undefined : region,
        timed: counted === 'seconds',
      },
      others,
    );
    if ('error' in result) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => null);
      setError(result.error);
      return;
    }
    if (editing) updateCustomExercise(editing.name, result);
    else addCustomExercise(result);
    onCreated({ ...result, custom: true });
  };

  return (
    <View style={{ gap: space.md, marginTop: space.lg }}>
      <View style={{ gap: 6 }}>
        <Text size={14} weight="bold" color={colors.inkMuted}>
          {t('program.create.name')}
        </Text>
        <Input
          maxFontSizeMultiplier={1.5}
          value={name}
          onChangeText={(text) => {
            setName(text);
            setError(null);
          }}
          placeholder={t('program.create.namePlaceholder')}
          placeholderTextColor={colors.inkFaint}
          maxLength={NAME_MAX}
          autoFocus={!initialName}
          returnKeyType="done"
          accessibilityLabel={t('program.create.nameA11y')}
          style={{
            minHeight: 54,
            paddingHorizontal: 16,
            paddingVertical: 0,
            borderRadius: radius.row,
            borderWidth: border.base,
            borderColor: error ? colors.danger : colors.outline,
            backgroundColor: colors.card,
            fontFamily: fonts.bold,
            fontSize: 17,
            color: colors.ink,
          }}
        />
        {error ? (
          <Text size={14} weight="bold" color={colors.danger} accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}
      </View>

      <Options
        label={t('program.create.muscle')}
        options={MUSCLE_CHOICES.map((id) => ({ id, label: MUSCLE_LABELS[id] }))}
        value={muscle}
        onChange={(next) => {
          setMuscle(next);
          // The main one is not "also"
          setAlso((list) => list.filter((m) => m !== next));
          setMusclesTouched(true);
          // Le haut des pecs n'a pas de sens pour le dos
          if (!regionsOf(next).includes(region as MuscleRegion)) setRegion('none');
        }}
      />
      {regions.length ? (
        <Options
          label={t('program.create.region')}
          options={[
            { id: 'none' as const, label: t('program.create.regionNone') },
            ...regions.map((id) => ({ id, label: t(`domain.programs.regions.${id}`) })),
          ]}
          value={region}
          onChange={setRegion}
        />
      ) : null}
      <MultiOptions
        label={t('program.create.also')}
        options={MUSCLE_CHOICES.filter((id) => id !== muscle).map((id) => ({ id, label: MUSCLE_LABELS[id] }))}
        values={also}
        onToggle={(id) => {
          setAlso((list) => (list.includes(id) ? list.filter((m) => m !== id) : [...list, id]));
          setMusclesTouched(true);
        }}
      />
      <Options
        label={t('program.create.equipment')}
        options={EQUIPMENTS.map((id) => ({ id, label: t(`program.equipment.${id}`) }))}
        value={equipment}
        onChange={setEquipment}
      />
      <Options
        label={t('program.create.counted')}
        options={[
          { id: 'reps' as const, label: t('program.create.countedReps') },
          { id: 'seconds' as const, label: t('program.create.countedSeconds') },
        ]}
        value={counted}
        onChange={setCounted}
      />
      <Text size={13} color={colors.inkMuted} style={{ lineHeight: 18 }}>
        {t('program.create.hint')}
      </Text>

      <View style={{ gap: space.sm }}>
        <StickerButton
          label={editing ? t('program.create.save') : t('program.create.submit')}
          size="small"
          onPress={save}
        />
        <StickerButton label={t('program.create.back')} variant="secondary" size="small" onPress={onCancel} />
      </View>
    </View>
  );
}

function Options<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text size={14} weight="bold" color={colors.inkMuted}>
        {label}
      </Text>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {options.map((o) => {
          const on = o.id === value;
          return (
            <Pressable
              key={o.id}
              onPress={() => {
                buzz('selection');
                onChange(o.id);
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={o.label}
              style={{
                minHeight: 44,
                paddingHorizontal: 14,
                justifyContent: 'center',
                borderRadius: radius.pill,
                borderWidth: on ? border.strong : border.base,
                borderColor: on ? colors.outlineStrong : colors.outlineSoft,
                backgroundColor: on ? colors.coralSoft : colors.card,
              }}
            >
              <Text size={15} weight={on ? 'black' : 'bold'} color={on ? colors.ink : colors.inkMuted}>
                {o.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Several can be on: "Travaille aussi". Same chips as Options, checkboxes for VoiceOver. */
function MultiOptions<T extends string>({
  label,
  options,
  values,
  onToggle,
}: {
  label: string;
  options: { id: T; label: string }[];
  values: T[];
  onToggle: (id: T) => void;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text size={14} weight="bold" color={colors.inkMuted}>
        {label}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {options.map((o) => {
          const on = values.includes(o.id);
          return (
            <Pressable
              key={o.id}
              onPress={() => {
                buzz('selection');
                onToggle(o.id);
              }}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={o.label}
              style={{
                minHeight: 44,
                paddingHorizontal: 14,
                justifyContent: 'center',
                borderRadius: radius.pill,
                borderWidth: on ? border.strong : border.base,
                borderColor: on ? colors.outlineStrong : colors.outlineSoft,
                borderStyle: on ? 'solid' : 'dashed',
                backgroundColor: on ? colors.coralSoft : colors.card,
              }}
            >
              <Text size={15} weight={on ? 'black' : 'bold'} color={on ? colors.ink : colors.inkMuted}>
                {on ? `✓ ${o.label}` : o.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
