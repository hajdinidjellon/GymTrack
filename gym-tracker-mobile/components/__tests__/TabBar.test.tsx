import { afterEach, describe, expect, it, jest } from '@jest/globals';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { tabIndexAt, TabBar } from '@/components/navigation/TabBar';
import { setLocale } from '@/i18n';

async function setup(index: number) {
  const navigation = { emitter: { emit: jest.fn(() => ({ defaultPrevented: false })) }, navigateToTab: jest.fn() };
  const state = {
    index,
    routes: ['index', 'progress', 'profile'].map((name) => ({ key: `${name}-key`, name })),
  };
  const props = { state, ...navigation } as unknown as React.ComponentProps<typeof TabBar>;
  await render(<TabBar {...props} />);
  return navigation;
}

describe('TabBar', () => {
  it('always shows every label and marks the active tab', async () => {
    await setup(1);
    expect(screen.getByText("Aujourd'hui")).toBeOnTheScreen();
    expect(screen.getByText('Profil')).toBeOnTheScreen();
    expect(screen.getByRole('tab', { name: 'Progrès' })).toBeSelected();
    expect(screen.getByRole('tab', { name: 'Profil' })).not.toBeSelected();
  });

  it('navigates to another tab', async () => {
    const navigation = await setup(0);
    await fireEvent.press(screen.getByRole('tab', { name: 'Profil' }));
    expect(navigation.navigateToTab).toHaveBeenCalledWith('profile-key');
  });

  it('does nothing when the active tab is pressed again', async () => {
    const navigation = await setup(0);
    await fireEvent.press(screen.getByRole('tab', { name: "Aujourd'hui" }));
    expect(navigation.navigateToTab).not.toHaveBeenCalled();
  });
});

describe('TabBar bubble', () => {
  it('draws one bubble once the rail has its size', async () => {
    await setup(2);
    expect(screen.queryByTestId('tab-bubble')).toBeNull();
    await fireEvent(screen.getByTestId('tab-rail'), 'layout', { nativeEvent: { layout: { width: 330, height: 68 } } });
    expect(screen.getByTestId('tab-bubble')).toBeOnTheScreen();
    expect(screen.getByRole('tab', { name: 'Profil' })).toBeSelected();
  });

  it('finds the tab under the finger, never outside the rail', () => {
    // 330 wide, padding 6, gap 6: three slots of 108
    expect(tabIndexAt(20, 330, 3)).toBe(0);
    expect(tabIndexAt(165, 330, 3)).toBe(1);
    expect(tabIndexAt(300, 330, 3)).toBe(2);
    expect(tabIndexAt(-40, 330, 3)).toBe(0);
    expect(tabIndexAt(900, 330, 3)).toBe(2);
  });
});

describe('TabBar in English', () => {
  afterEach(() => setLocale('fr'));

  it('shows the English labels', async () => {
    setLocale('en');
    await setup(0);
    expect(screen.getByRole('tab', { name: 'Today' })).toBeSelected();
    expect(screen.getByText('Progress')).toBeOnTheScreen();
    expect(screen.getByText('Profile')).toBeOnTheScreen();
  });
});
