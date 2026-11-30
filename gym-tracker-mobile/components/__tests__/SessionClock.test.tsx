import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import React from 'react';
import { act, render, screen } from '@testing-library/react-native';
import { SessionClock } from '@/components/session/SessionClock';

const START = new Date('2026-12-01T18:00:00Z');

beforeEach(() => {
  jest.useFakeTimers({ now: START.getTime() + 23 * 60_000 + 14_000 });
});

afterEach(() => {
  jest.useRealTimers();
});

describe('SessionClock', () => {
  it('shows the time since the session started, and keeps counting', async () => {
    await render(<SessionClock startedAt={START.toISOString()} />);
    expect(screen.getByText('23:14')).toBeOnTheScreen();
    expect(screen.getByLabelText('Séance commencée il y a 23:14')).toBeOnTheScreen();
    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    expect(screen.getByText('23:16')).toBeOnTheScreen();
  });

  it('goes past the hour', async () => {
    await render(<SessionClock startedAt={new Date(START.getTime() - 3600_000).toISOString()} />);
    expect(screen.getByText('1:23:14')).toBeOnTheScreen();
  });
});
