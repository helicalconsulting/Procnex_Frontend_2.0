import React, { useEffect, useState } from 'react';

interface TypewriterTextProps {
  text: string;
  /** Skip animation and render full text immediately */
  skipAnimation?: boolean;
  /** Show blinking .typewriter-cursor while typing */
  showCursor?: boolean;
  /** Target total duration in ms (clamped ~800ms–1800ms) */
  targetDurationMs?: number;
  className?: string;
  onComplete?: () => void;
  children?: (visibleText: string, isDone: boolean) => React.ReactNode;
}

export const TypewriterText: React.FC<TypewriterTextProps> = ({
  text,
  skipAnimation = false,
  showCursor = true,
  targetDurationMs,
  className = '',
  onComplete,
  children,
}) => {
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const shouldSkip = skipAnimation || prefersReducedMotion || !text;
  const [visibleLength, setVisibleLength] = useState<number>(shouldSkip ? text.length : 0);

  useEffect(() => {
    if (shouldSkip) {
      setVisibleLength(text.length);
      onComplete?.();
      return;
    }

    setVisibleLength(0);
    const totalLen = text.length;
    // Adaptive total duration between 800ms and 1800ms regardless of text length
    const duration =
      targetDurationMs ?? Math.min(1800, Math.max(800, Math.round(totalLen * 4)));
    const tickMs = 24;
    const totalTicks = Math.max(1, Math.floor(duration / tickMs));
    const chunkSize = Math.max(1, Math.ceil(totalLen / totalTicks));

    let current = 0;
    const timer = window.setInterval(() => {
      current = Math.min(totalLen, current + chunkSize);
      setVisibleLength(current);
      if (current >= totalLen) {
        window.clearInterval(timer);
        onComplete?.();
      }
    }, tickMs);

    return () => window.clearInterval(timer);
  }, [text, shouldSkip, targetDurationMs]);

  const visibleText = text.slice(0, visibleLength);
  const isDone = visibleLength >= text.length;

  if (children) {
    return (
      <>
        {children(visibleText, isDone)}
        {showCursor && !isDone && <span className="typewriter-cursor" aria-hidden="true" />}
      </>
    );
  }

  return (
    <span className={className}>
      {visibleText}
      {showCursor && !isDone && <span className="typewriter-cursor" aria-hidden="true" />}
    </span>
  );
};
