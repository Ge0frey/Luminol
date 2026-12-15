"use client";
import { useId } from "react";
import { useMode } from "@/lib/client/store";

/** F8: one switch changes every finding's wording; nothing is fetched again. */
export function ModeSwitch() {
  const [mode, setMode] = useMode();
  const name = useId();
  return (
    <fieldset className="mode">
      <legend className="vh">Wording</legend>
      <label>
        <input type="radio" name={name} value="plain" checked={mode === "plain"} onChange={() => setMode("plain")} />
        <span>Plain</span>
      </label>
      <label>
        <input type="radio" name={name} value="technical" checked={mode === "technical"} onChange={() => setMode("technical")} />
        <span>Technical</span>
      </label>
    </fieldset>
  );
}
