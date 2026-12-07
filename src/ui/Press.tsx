/** A button surface that sinks a little under the finger. */
import { useState } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type Props = Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle> };

export function Press({ style, onPressIn, onPressOut, ...props }: Props) {
  const [down, setDown] = useState(false);
  const still = useReducedMotion();
  return (
    <AnimatedPressable
      {...props}
      onPressIn={(event) => {
        setDown(true);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        setDown(false);
        onPressOut?.(event);
      }}
      style={[
        style,
        {
          transform: [{ scale: down && !still ? 0.96 : 1 }],
          opacity: props.disabled ? 0.4 : down ? 0.85 : 1,
          transitionProperty: ['transform', 'opacity'],
          transitionDuration: 120,
          transitionTimingFunction: 'ease-out',
        },
      ]}
    />
  );
}
