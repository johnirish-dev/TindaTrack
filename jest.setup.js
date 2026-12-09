/* Motion runs on the phone; in tests an animated view is a plain one. */
/* global jest */
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  const motion = { duration: () => motion };
  return {
    __esModule: true,
    default: { View, createAnimatedComponent: (component) => component },
    useReducedMotion: () => false,
    useSharedValue: (value) => ({ get: () => value, set: () => {} }),
    useAnimatedProps: (work) => work(),
    withTiming: (value) => value,
    FadeIn: motion,
    ZoomIn: motion,
    FadeInDown: motion,
    FadeOut: motion,
    LinearTransition: motion,
  };
});
