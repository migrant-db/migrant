/** @jsxImportSource @opentui/react */
import { useEffect, useState } from "react";

const FRAMES = ["·  ", "·· ", "···", " ··", "  ·", "   "];
const FRAME_MS = 120;
const WORDS = ["Thinking", "Pondering", "Untangling", "Spelunking", "Percolating", "Mulling", "Sleuthing", "Crunching"];

/** Without a label, a random loading word is shown. */
export function Spinner({ label }: { label?: string | undefined }) {
  const [tick, setTick] = useState(0);
  const [startedAt] = useState(() => Date.now());
  const [word] = useState(() => WORDS[Math.floor(Math.random() * WORDS.length)]!);

  useEffect(() => {
    const interval = setInterval(() => setTick((t) => t + 1), FRAME_MS);
    return () => clearInterval(interval);
  }, []);

  const seconds = Math.floor((Date.now() - startedAt) / 1000);
  const text = (label || word).replace(/\.+$/, "");

  return (
    <box style={{ flexDirection: "row" }}>
      <text style={{ fg: "#3d7a5c" }}>{FRAMES[tick % FRAMES.length]}</text>
      <text style={{ fg: "#5a5a5a" }}>{` ${text}...${seconds > 0 ? ` (${seconds}s)` : ""}`}</text>
    </box>
  );
}
