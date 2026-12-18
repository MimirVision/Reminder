import { AccessibilityInfo, LayoutAnimation } from 'react-native';

// Respect "Reduce Motion": the rows then change at once instead of sliding.
let reduce = false;
AccessibilityInfo.isReduceMotionEnabled().then((v) => { reduce = v; }).catch(() => {});
AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => { reduce = v; });

/** Call just before a state change that adds, removes or moves rows: the rows slide and fade instead of jumping. */
export function glide(): void {
  if (reduce) return;
  LayoutAnimation.configureNext(LayoutAnimation.create(220, LayoutAnimation.Types.easeInEaseOut, LayoutAnimation.Properties.opacity));
}
