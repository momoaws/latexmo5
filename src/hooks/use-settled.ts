import { useEffect, useState } from "react";

/**
 * The value once it has stayed the same for `delay` milliseconds, for work that takes long and may
 * wait for a pause in typing. Another `key`, such as another file, counts at once.
 */
export function useSettled<T>(value: T, delay: number, key = ""): T {
  const [settled, setSettled] = useState({ value, key });
  useEffect(() => {
    if (settled.key === key && Object.is(settled.value, value)) return;
    const timer = window.setTimeout(
      () => setSettled({ value, key }),
      settled.key === key ? delay : 0,
    );
    return () => window.clearTimeout(timer);
  }, [value, key, delay, settled]);
  return settled.key === key ? settled.value : value;
}
