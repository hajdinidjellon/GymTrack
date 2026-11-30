import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { WeekCalendar } from '@/components/stats/WeekCalendar';
import type { Workout } from '@/types';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
const { router } = jest.requireMock<{ router: { push: jest.Mock } }>('expo-router');

// Thursday 22 October 2026, noon
const now = new Date(2026, 9, 22, 12);
const session = (id: string, day: number, hour = 18) =>
  ({ id, date: new Date(2026, 9, day, hour).toISOString() }) as Workout;
const workouts = [session('mon', 19), session('last', 13), session('a', 6, 8), session('b', 6)];

beforeEach(() => {
  router.push.mockClear();
});

describe('WeekCalendar', () => {
  it('shows this week, and opens the session of a trained day', async () => {
    await render(<WeekCalendar workouts={workouts} perWeek={3} now={now} />);
    expect(screen.getByText('Cette semaine')).toBeOnTheScreen();
    expect(screen.getByText('Encore 2 séances cette semaine')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Semaine suivante' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: /^Voir la séance du lundi 19/i }));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/history/[id]', params: { id: 'mon' } });
  });

  it('goes back a week with the arrow or a swipe, and comes back', async () => {
    await render(<WeekCalendar workouts={workouts} perWeek={3} now={now} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Semaine précédente' }));
    expect(screen.getByText('Semaine dernière')).toBeOnTheScreen();
    expect(screen.getByText('1 séance cette semaine-là')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Semaine précédente' }));
    expect(screen.getByText(/^Semaine du /)).toBeOnTheScreen();
    // Two sessions that day: the whole history
    await fireEvent.press(screen.getByRole('button', { name: /^Voir la séance du mardi 6/i }));
    expect(router.push).toHaveBeenCalledWith('/history');
    await fireEvent.press(screen.getByRole('button', { name: 'Semaine suivante' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Semaine suivante' }));
    expect(screen.getByText('Cette semaine')).toBeOnTheScreen();
  });

  it('shows the whole month, month by month', async () => {
    await render(<WeekCalendar workouts={workouts} perWeek={3} now={now} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Voir le mois' }));
    expect(screen.getByText('Octobre 2026')).toBeOnTheScreen();
    expect(screen.getAllByRole('button', { name: /^Voir la séance du/ })).toHaveLength(3);
    await fireEvent.press(screen.getByRole('button', { name: 'Mois précédent' }));
    expect(screen.getByText('Septembre 2026')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Voir la semaine' }));
    expect(screen.getByText('Cette semaine')).toBeOnTheScreen();
  });
});
