import React from 'react';
import { View } from 'react-native';
import { border, colors, radius } from '@/constants/theme';
import { formatClock } from '@/domain/format';
import { useElapsedSeconds } from '@/hooks/useSessionClock';
import { Text } from '@/components/ui/Text';
import { t } from '@/i18n';

/**
 * The time since the session started, top of the logger, while working as while resting.
 * Its own component: only it redraws every second.
 */
export function SessionClock({ startedAt }: { startedAt: string }) {
  const elapsed = useElapsedSeconds(startedAt);
  return (
    <View
      accessible
      accessibilityRole="timer"
      accessibilityLabel={t('session.logger.clockA11y', { time: formatClock(elapsed) })}
      style={{
        minHeight: 30,
        paddingHorizontal: 10,
        justifyContent: 'center',
        borderRadius: radius.pill,
        borderWidth: border.base,
        borderColor: colors.frame,
        backgroundColor: colors.card,
      }}
    >
      <Text size={15} weight="black" style={{ fontVariant: ['tabular-nums'] }}>
        {formatClock(elapsed)}
      </Text>
    </View>
  );
}
