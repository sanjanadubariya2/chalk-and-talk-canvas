import { useLayoutEffect } from 'react';
import { applyAccessAttributes, useAccessSettings } from './access-settings';

/** Keeps the access attributes on <html> in step with the settings. Renders nothing. */
export function AccessAttributes() {
  const highContrast = useAccessSettings((s) => s.highContrast);
  const easyRead = useAccessSettings((s) => s.easyRead);
  const reduceMotion = useAccessSettings((s) => s.reduceMotion);
  const lowPower = useAccessSettings((s) => s.lowPower);
  useLayoutEffect(() => {
    applyAccessAttributes(
      { highContrast, easyRead, reduceMotion, lowPower },
      document.documentElement,
    );
  }, [highContrast, easyRead, reduceMotion, lowPower]);
  return null;
}
