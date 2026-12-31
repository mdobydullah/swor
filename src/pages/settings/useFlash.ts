import { useCallback, useEffect, useRef, useState } from "react";

/** True for two seconds after each call, for "Saved" confirmations. */
export function useFlash(): [boolean, () => void] {
  const [visible, setVisible] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const flash = useCallback(() => {
    clearTimeout(timer.current);
    setVisible(true);
    timer.current = setTimeout(() => setVisible(false), 2000);
  }, []);

  return [visible, flash];
}
