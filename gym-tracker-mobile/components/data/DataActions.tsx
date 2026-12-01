import React from 'react';
import { Alert, View } from 'react-native';
import { colors, space } from '@/constants/theme';
import { backupFileName, makeBackup, parseBackup } from '@/domain/backup';
import { workoutsToCsv } from '@/domain/exportCsv';
import { importWorkouts, type ImportResult } from '@/domain/importWorkouts';
import { applyShare, makeShare, parseShare, shareFileName, shareSummary } from '@/domain/share';
import { pickTextFile, shareFile } from '@/services/files';
import { logger } from '@/services/logger';
import { useProfileStore } from '@/stores/profileStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { useWorkoutStore } from '@/stores/workoutStore';
import { StickerButton } from '@/components/ui/StickerButton';
import { StickerCard } from '@/components/ui/StickerCard';
import { Text } from '@/components/ui/Text';
import { t } from '@/i18n';

/** Any file: the content is checked after, with a clear message when it is not the right one. */
const ANY = ['*/*'];

/** Runs a file action; a crash becomes a message, never a silent failure. */
async function guarded(label: string, action: () => Promise<void>) {
  try {
    await action();
  } catch (error) {
    logger.warn(`${label} failed`, error);
    Alert.alert(t('data.failTitle'), t('data.failText'));
  }
}

export function createBackup() {
  return guarded('backup', async () => {
    const now = new Date();
    const content = makeBackup(
      {
        profile: useProfileStore.getState().profile,
        workouts: useWorkoutStore.getState().workouts,
        settings: useSettingsStore.getState().settings,
      },
      now,
    );
    await shareFile(backupFileName(now), content, 'application/json', t('data.backup.shareTitle'));
  });
}

export function restoreBackup() {
  return guarded('restore', async () => {
    const text = await pickTextFile(ANY);
    if (text === null) return;
    const backup = parseBackup(text);
    if (typeof backup === 'string') {
      Alert.alert(
        t('data.failTitle'),
        t(backup === 'newerVersion' ? 'data.backup.newerVersion' : 'data.backup.notBackup'),
      );
      return;
    }
    Alert.alert(t('data.backup.confirmTitle'), t('data.backup.confirmText', { count: backup.workouts.length }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('data.backup.confirm'),
        onPress: () =>
          void guarded('restore', async () => {
            if (backup.profile) await useProfileStore.getState().saveProfile(backup.profile);
            useSettingsStore.getState().updateSettings(backup.settings);
            const added = await useWorkoutStore.getState().importWorkouts(backup.workouts);
            const lines = [t('data.backup.added', { count: added })];
            if (backup.rejected) lines.push(t('data.backup.rejected', { count: backup.rejected }));
            Alert.alert(t('data.backup.doneTitle'), lines.join('\n'));
          }),
      },
    ]);
  });
}

/** "Partager mon programme": the file for a friend, through the share sheet. */
export function shareProgram() {
  return guarded('share', async () => {
    const profile = useProfileStore.getState().profile;
    if (!profile) {
      Alert.alert(t('data.failTitle'), t('data.share.noProfile'));
      return;
    }
    const content = makeShare(
      { profile, settings: useSettingsStore.getState().settings, workouts: useWorkoutStore.getState().workouts },
      new Date(),
    );
    await shareFile(shareFileName(profile.name), content, 'application/json', t('data.share.shareTitle'));
  });
}

/** "Ouvrir le programme d'un pote": what it brings, asked first, then it is theirs. */
export function receiveProgram() {
  return guarded('receive', async () => {
    const profile = useProfileStore.getState().profile;
    if (!profile) {
      Alert.alert(t('data.failTitle'), t('data.share.noProfile'));
      return;
    }
    const text = await pickTextFile(ANY);
    if (text === null) return;
    const share = parseShare(text);
    if (typeof share === 'string') {
      Alert.alert(t('data.failTitle'), t(share === 'newerVersion' ? 'data.share.newerVersion' : 'data.share.notShare'));
      return;
    }
    const { sessions, weights } = shareSummary(share);
    const lines = [t('data.share.confirmText', { count: sessions })];
    if (weights > 0) lines.push(t('data.share.confirmWeights'));
    Alert.alert(
      share.from ? t('data.share.confirmTitle', { from: share.from }) : t('data.share.confirmTitleNoName'),
      lines.join('\n\n'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('data.share.confirm'),
          onPress: () =>
            void guarded('receive', async () => {
              const next = applyShare({ profile, settings: useSettingsStore.getState().settings }, share);
              await useProfileStore.getState().saveProfile(next.profile);
              useSettingsStore.getState().updateSettings(next.settings);
              Alert.alert(t('data.share.doneTitle'), t('data.share.doneText'));
            }),
        },
      ],
    );
  });
}

/** What the import did, one line per fact, nothing hidden. */
export function importSummary(result: ImportResult, added: number): string {
  const source = result.source === 'strong' ? 'Strong' : 'Hevy';
  const lines = [added ? t('data.import.added', { count: added, source }) : t('data.import.nothingNew')];
  if (result.recognized) lines.push(t('data.import.recognized', { count: result.recognized }));
  if (result.unknown) lines.push(t('data.import.unknown', { count: result.unknown }));
  if (result.skipped) lines.push(t('data.import.skipped', { count: result.skipped }));
  if (result.source === 'strong') lines.push(t('data.import.strongKilos'));
  return lines.join('\n');
}

export function importCsv() {
  return guarded('import', async () => {
    const text = await pickTextFile(ANY);
    if (text === null) return;
    const result = importWorkouts(text, useSettingsStore.getState().settings.customExercises);
    if (typeof result === 'string') {
      Alert.alert(t('data.import.errorTitle'), t(`data.import.${result}`));
      return;
    }
    const added = await useWorkoutStore.getState().importWorkouts(result.workouts);
    Alert.alert(t('data.import.doneTitle'), importSummary(result, added));
  });
}

export function exportCsv() {
  return guarded('export', async () => {
    const { workouts } = useWorkoutStore.getState();
    if (workouts.length === 0) {
      Alert.alert(t('data.csv.emptyTitle'), t('data.csv.emptyText'));
      return;
    }
    await shareFile(backupFileName(new Date(), 'csv'), workoutsToCsv(workouts), 'text/csv', t('data.csv.shareTitle'));
  });
}

/** The three ways in and out of the app, each with one line saying what it does. */
export function DataActions() {
  return (
    <View style={{ gap: space.lg }}>
      <Section title={t('data.share.title')} text={t('data.share.text')}>
        <StickerButton
          label={t('data.share.send')}
          variant="secondary"
          size="small"
          onPress={() => void shareProgram()}
        />
        <StickerButton
          label={t('data.share.receive')}
          variant="secondary"
          size="small"
          onPress={() => void receiveProgram()}
        />
      </Section>
      <Section title={t('data.backup.title')} text={t('data.backup.text')}>
        <StickerButton label={t('data.backup.create')} size="small" onPress={() => void createBackup()} />
        <StickerButton
          label={t('data.backup.restore')}
          variant="secondary"
          size="small"
          onPress={() => void restoreBackup()}
        />
      </Section>
      <Section title={t('data.import.title')} text={t('data.import.text')}>
        <StickerButton
          label={t('data.import.button')}
          variant="secondary"
          size="small"
          onPress={() => void importCsv()}
        />
      </Section>
      <Section title={t('data.csv.title')} text={t('data.csv.text')}>
        <StickerButton label={t('data.csv.button')} variant="secondary" size="small" onPress={() => void exportCsv()} />
      </Section>
    </View>
  );
}

function Section({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <StickerCard style={{ gap: space.sm + 2 }}>
      <Text size={19} weight="black" accessibilityRole="header">
        {title}
      </Text>
      <Text size={15} color={colors.inkMuted} style={{ lineHeight: 21 }}>
        {text}
      </Text>
      <View style={{ gap: space.sm, marginTop: 4 }}>{children}</View>
    </StickerCard>
  );
}
