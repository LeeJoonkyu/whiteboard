import { useCallback, useRef } from 'react';
import { nanoid } from 'nanoid';
import * as Y from 'yjs';
import {
  Y_KEYS,
  DEFAULT_STROKE_STYLE,
  type Stroke,
  type StrokePartial,
  type StrokePoint,
} from '@protocol/yjs-doc';

const PARTIAL_FLUSH_INTERVAL_MS = 50;

export interface PenToolHandles {
  onPointerDown: (x: number, y: number) => void;
  onPointerMove: (x: number, y: number) => void;
  onPointerUp: () => void;
}

export interface PenToolOptions {
  doc: Y.Doc | null;
  sessionId: string | null;
  active: boolean;
}

interface DrawingState {
  strokeId: string;
  startedAtMs: number;
  pendingPoints: StrokePoint[];
  flushTimer: ReturnType<typeof setTimeout> | null;
}

export function usePenTool({ doc, sessionId, active }: PenToolOptions): PenToolHandles {
  const drawingRef = useRef<DrawingState | null>(null);

  const flushPending = useCallback(() => {
    if (!doc || !sessionId) return;
    const state = drawingRef.current;
    if (!state || state.pendingPoints.length === 0) return;
    const inProgress = doc.getMap<StrokePartial>(Y_KEYS.inProgressStrokes);
    const current = inProgress.get(sessionId);
    if (!current) return;
    const points = current.points.concat(state.pendingPoints);
    state.pendingPoints = [];
    doc.transact(() => {
      inProgress.set(sessionId, { ...current, points });
    });
  }, [doc, sessionId]);

  const scheduleFlush = useCallback(() => {
    const state = drawingRef.current;
    if (!state || state.flushTimer !== null) return;
    state.flushTimer = setTimeout(() => {
      if (drawingRef.current) drawingRef.current.flushTimer = null;
      flushPending();
    }, PARTIAL_FLUSH_INTERVAL_MS);
  }, [flushPending]);

  const onPointerDown = useCallback(
    (x: number, y: number) => {
      if (!doc || !sessionId || !active) return;
      // If a previous stroke didn't end cleanly, drop it (defensive).
      if (drawingRef.current?.flushTimer) clearTimeout(drawingRef.current.flushTimer);

      const strokeId = nanoid();
      const startedAtMs = performance.now();
      const initialPoint: StrokePoint = { x, y, t: 0 };

      const inProgress = doc.getMap<StrokePartial>(Y_KEYS.inProgressStrokes);
      doc.transact(() => {
        const partial: StrokePartial = {
          id: strokeId,
          points: [initialPoint],
          style: DEFAULT_STROKE_STYLE,
        };
        inProgress.set(sessionId, partial);
      });

      drawingRef.current = {
        strokeId,
        startedAtMs,
        pendingPoints: [],
        flushTimer: null,
      };
    },
    [doc, sessionId, active]
  );

  const onPointerMove = useCallback(
    (x: number, y: number) => {
      const state = drawingRef.current;
      if (!state) return;
      const t = performance.now() - state.startedAtMs;
      state.pendingPoints.push({ x, y, t });
      scheduleFlush();
    },
    [scheduleFlush]
  );

  const onPointerUp = useCallback(() => {
    if (!doc || !sessionId) return;
    const state = drawingRef.current;
    if (!state) return;
    if (state.flushTimer) {
      clearTimeout(state.flushTimer);
      state.flushTimer = null;
    }

    // Drain any remaining points, then move in-progress → completed atomically.
    const inProgress = doc.getMap<StrokePartial>(Y_KEYS.inProgressStrokes);
    const partial = inProgress.get(sessionId);
    if (!partial) {
      drawingRef.current = null;
      return;
    }
    const finalPoints = partial.points.concat(state.pendingPoints);
    const final: Stroke = {
      ...partial,
      points: finalPoints,
      authorSessionId: sessionId,
    };
    const strokes = doc.getArray<Stroke>(Y_KEYS.strokes);
    doc.transact(() => {
      strokes.push([final]);
      inProgress.delete(sessionId);
    });
    drawingRef.current = null;
  }, [doc, sessionId]);

  return { onPointerDown, onPointerMove, onPointerUp };
}
