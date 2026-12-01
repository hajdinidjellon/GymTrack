import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, View, type LayoutChangeEvent } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import type { Tabs } from 'expo-router/js-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { border, colors, hardShadow, radius, space, springs } from '@/constants/theme';
import { Text } from '@/components/ui/Text';
import { BarIcon, ProfileIcon, ProgressIcon } from '@/components/ui/icons';
import { t } from '@/i18n';

type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];

export const TABS: Record<string, { label: string; Icon: typeof BarIcon }> = {
  index: {
    get label() {
      return t('home.tabs.today');
    },
    Icon: BarIcon,
  },
  progress: {
    get label() {
      return t('home.tabs.progress');
    },
    Icon: ProgressIcon,
  },
  profile: {
    get label() {
      return t('home.tabs.profile');
    },
    Icon: ProfileIcon,
  },
};

/** Inside the rail: its padding, and the gap between two tabs. */
const PAD = 6;
const GAP = 6;
/** A finger moving sideways this far drags the bubble instead of tapping a tab. */
const DRAG = 6;

/** The tab under `x` (from the rail's left edge), on a rail `width` wide with `count` tabs. */
export function tabIndexAt(x: number, width: number, count: number): number {
  const slot = (width - 2 * PAD + GAP) / count;
  return Math.min(count - 1, Math.max(0, Math.floor((x - PAD) / slot)));
}

const spring = { ...springs.snappy, reduceMotion: ReduceMotion.System };

/**
 * Sticker rail. Every tab keeps its label; the active one sits on an outlined
 * coral bubble with bold text (two cues, never colour alone). The bubble slides
 * from tab to tab, and a finger can drag it along the rail, like on iOS: it
 * lifts under the finger, and the tab it is let go on opens.
 */
export function TabBar({ state, emitter, navigateToTab }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const routes = state.routes.filter((r) => TABS[r.name]);
  const count = Math.max(1, routes.length);
  const focusedIndex = Math.max(
    0,
    routes.findIndex((r) => r.key === state.routes[state.index]?.key),
  );
  const [width, setWidth] = useState(0);
  // The tab the dragged bubble is over: its label turns bold before the finger lifts
  const [over, setOver] = useState<number | null>(null);
  const rail = useRef<React.ComponentRef<typeof View>>(null);
  const railLeft = useRef(0);

  const slot = width > 0 ? (width - 2 * PAD + GAP) / count : 0;
  const x = useSharedValue(PAD);
  const lift = useSharedValue(0);
  useEffect(() => {
    if (slot > 0) x.value = withSpring(PAD + focusedIndex * slot, spring);
  }, [focusedIndex, slot, x]);

  const open = (index: number) => {
    const route = routes[index];
    if (!route) return;
    const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (index === focusedIndex || event.defaultPrevented) return;
    Haptics.selectionAsync().catch(() => null);
    navigateToTab(route.key);
  };
  // The latest values for the drag, whose handlers are made once
  const live = useRef({ slot, count, focusedIndex, open });
  useEffect(() => {
    live.current = { slot, count, focusedIndex, open };
  });

  const drag = useMemo(() => {
    let last = -1;
    const follow = (pageX: number) => {
      const { slot: s, count: n } = live.current;
      const centre = pageX - railLeft.current;
      const left = Math.min(PAD + (n - 1) * s, Math.max(PAD, centre - (s - GAP) / 2));
      x.value = left;
      const index = tabIndexAt(centre, 2 * PAD - GAP + n * s, n);
      if (index !== last) {
        if (last !== -1) Haptics.selectionAsync().catch(() => null);
        last = index;
        setOver(index);
      }
      return index;
    };
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > DRAG && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderGrant: (_, g) => {
        last = -1;
        lift.value = withSpring(1, spring);
        follow(g.moveX);
      },
      onPanResponderMove: (_, g) => {
        follow(g.moveX);
      },
      onPanResponderRelease: (_, g) => {
        const index = follow(g.moveX);
        lift.value = withSpring(0, spring);
        setOver(null);
        const { slot: s, focusedIndex: focused } = live.current;
        // Back to its tab first: if the new one opens, the effect moves it on from there
        x.value = withSpring(PAD + (index === focused ? focused : index) * s, spring);
        live.current.open(index);
      },
      onPanResponderTerminate: () => {
        const { slot: s, focusedIndex: focused } = live.current;
        lift.value = withSpring(0, spring);
        setOver(null);
        x.value = withSpring(PAD + focused * s, spring);
      },
    });
  }, [lift, x]);

  const bubble = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { scale: 1 + 0.08 * lift.value }],
  }));

  const onLayout = (e: LayoutChangeEvent) => {
    setWidth(e.nativeEvent.layout.width);
    // Where the rail starts on screen: the drag turns the finger's position into a tab
    const node = rail.current;
    if (node && typeof node.measureInWindow === 'function') {
      node.measureInWindow((left) => {
        railLeft.current = left;
      });
    }
  };

  const active = over ?? focusedIndex;
  return (
    <View
      style={{
        backgroundColor: colors.paper,
        paddingHorizontal: space.lg,
        paddingTop: space.sm,
        paddingBottom: Math.max(insets.bottom, space.md),
      }}
    >
      {/* Measured apart from the rail: same size, and no touch handlers in the way */}
      <View ref={rail} onLayout={onLayout} testID="tab-rail">
        <View
          accessibilityRole="tablist"
          {...drag.panHandlers}
          style={{
            flexDirection: 'row',
            height: 68,
            padding: PAD,
            gap: GAP,
            borderRadius: radius.pill,
            backgroundColor: colors.card,
            borderWidth: border.strong,
            borderColor: colors.frame,
            ...hardShadow(4),
          }}
        >
          {/* The bubble under the active tab: drawn once, it slides */}
          {slot > 0 ? (
            <Animated.View
              pointerEvents="none"
              testID="tab-bubble"
              style={[
                {
                  position: 'absolute',
                  // Absolute children start inside the border, padding included: the translate places it
                  top: PAD,
                  bottom: PAD,
                  left: 0,
                  width: slot - GAP,
                  borderRadius: radius.pill,
                  borderWidth: border.base,
                  borderColor: colors.outline,
                  backgroundColor: colors.coralSoft,
                },
                bubble,
              ]}
            />
          ) : null}
          {routes.map((route, i) => {
            const tab = TABS[route.name]!;
            const focused = focusedIndex === i;
            const { Icon, label } = tab;
            const tint = active === i ? colors.ink : colors.inkMuted;
            return (
              <Pressable
                key={route.key}
                testID={`tab-${route.name}`}
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                accessibilityLabel={label}
                onPress={() => open(i)}
                style={({ pressed }) => ({
                  flex: 1,
                  borderRadius: radius.pill,
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 3,
                  backgroundColor: pressed && !focused ? colors.paper : 'transparent',
                })}
              >
                <Icon color={tint} size={20} />
                <Text
                  size={12}
                  maxFontSizeMultiplier={1.3}
                  weight={active === i ? 'black' : 'semibold'}
                  color={tint}
                  numberOfLines={1}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}
