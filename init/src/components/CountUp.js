// Counts a figure up from 0 to its value, keeping its currency sign and format.
import { Children, useEffect, useState } from "react";

const FIGURE = /^([^\d-]{0,4})([\d,]+(?:\.\d+)?)(\D*)$/;
const DURATION = 900;

const CountUp = ({ children }) => {
  const parts = Children.toArray(children);
  const plain = parts.every((p) => typeof p === "string" || typeof p === "number");
  const match = plain ? parts.join("").match(FIGURE) : null;
  const target = match ? Number(match[2].replace(/,/g, "")) : 0;
  const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const [value, setValue] = useState(0);

  useEffect(() => {
    if (!target || still) return;
    let frame;
    let start;
    const tick = (now) => {
      start = start ?? now;
      const t = Math.min((now - start) / DURATION, 1);
      setValue(target * (1 - Math.pow(1 - t, 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, still]);

  // Not a single figure (or nothing to count): show it as it is.
  if (!match || !target || still || value === target) return children ?? null;

  const decimals = (match[2].split(".")[1] || "").length;
  const shown = value.toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: match[2].includes(","),
  });
  return `${match[1]}${shown}${match[3]}`;
};

export default CountUp;
