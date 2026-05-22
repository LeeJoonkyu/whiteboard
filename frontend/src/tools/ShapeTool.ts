import { useCallback } from 'react';
import { nanoid } from 'nanoid';
import * as Y from 'yjs';
import { Y_KEYS, type Shape, type ShapeKind } from '@protocol/yjs-doc';

const DEFAULT_RECT_W = 120;
const DEFAULT_RECT_H = 80;
const DEFAULT_CIRCLE_DIAMETER = 100;

export interface ShapeToolHandles {
  onPointerDown: (x: number, y: number) => void;
}

export interface ShapeToolOptions {
  doc: Y.Doc | null;
  sessionId: string | null;
  kind: ShapeKind | null;
  active: boolean;
}

/**
 * Adds a new shape at the click position. Dragging existing shapes is
 * handled by ShapesLayer via Konva's `draggable` prop.
 */
export function useShapeTool({ doc, sessionId, kind, active }: ShapeToolOptions): ShapeToolHandles {
  const onPointerDown = useCallback(
    (x: number, y: number) => {
      if (!doc || !sessionId || !kind || !active) return;
      const id = nanoid();
      const shape: Shape =
        kind === 'rect'
          ? {
              kind: 'rect',
              x: x - DEFAULT_RECT_W / 2,
              y: y - DEFAULT_RECT_H / 2,
              w: DEFAULT_RECT_W,
              h: DEFAULT_RECT_H,
              authorSessionId: sessionId,
            }
          : {
              kind: 'circle',
              x: x - DEFAULT_CIRCLE_DIAMETER / 2,
              y: y - DEFAULT_CIRCLE_DIAMETER / 2,
              w: DEFAULT_CIRCLE_DIAMETER,
              h: DEFAULT_CIRCLE_DIAMETER,
              authorSessionId: sessionId,
            };
      const shapes = doc.getMap<Shape>(Y_KEYS.shapes);
      doc.transact(() => {
        shapes.set(id, shape);
      });
    },
    [doc, sessionId, kind, active]
  );

  return { onPointerDown };
}
