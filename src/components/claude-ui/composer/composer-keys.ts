/**
 * Pure composer keyboard classification ported directly from OpenClaudeDesktop
 * (`next-4.16336.0/app/src/composer-keys-model.mjs`).
 *
 * License (preserved per MIT terms):
 * MIT License
 * Copyright (c) 2026 oleyyu / FuckAssropic
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 */

export interface KeyEventLike {
  key?: string;
  keyCode?: number;
  isComposing?: boolean;
  nativeEvent?: { isComposing?: boolean };
  defaultPrevented?: boolean;
  repeat?: boolean;
}

export function isComposingEvent(event: KeyEventLike | null | undefined): boolean {
  return !!(
    event?.isComposing ||
    event?.nativeEvent?.isComposing ||
    event?.key === "Process" ||
    event?.keyCode === 229
  );
}

export function escapeAction({
  event,
  running = false,
  interrupting = false,
  escapeClaimed = false,
  popupOpen = false,
  stopLatched = false,
}: {
  event: KeyEventLike | null | undefined;
  running?: boolean;
  interrupting?: boolean;
  escapeClaimed?: boolean;
  popupOpen?: boolean;
  stopLatched?: boolean;
}): "none" | "swallow" | "close" | "stop" {
  if (event?.defaultPrevented) return "none";
  if (isComposingEvent(event)) return "swallow";
  if (popupOpen) return "close";
  if (running && !interrupting) {
    if (escapeClaimed) return "none";
    return stopLatched ? "none" : "stop";
  }
  return "none";
}

export function idleEscapeBlurs({
  event,
  running = false,
  afterStop = false,
}: {
  event?: KeyEventLike | null;
  running?: boolean;
  afterStop?: boolean;
} = {}): boolean {
  return !running && !event?.defaultPrevented && !event?.repeat && !afterStop;
}
