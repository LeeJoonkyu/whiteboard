import { Layer, Rect, Circle } from 'react-konva';
import type Konva from 'konva';
import * as Y from 'yjs';
import { Y_KEYS, type Shape } from '@protocol/yjs-doc';
import type { ShapeWithId } from './yjs-binding';

const SHAPE_DRAG_THROTTLE_MS = 50;

export interface ShapesLayerProps {
  shapes: ShapeWithId[];
  doc: Y.Doc | null;
  /** True while the shape tool (rect/circle) is selected — required to enable dragging. */
  draggable: boolean;
}

interface DragState {
  lastSentAtMs: number;
}

/**
 * Renders shapes (rect/circle) from the Y.Map and lets the user drag them.
 * Drag positions are streamed to Y.Map (throttled), and the final position
 * commits on dragend. Yjs CRDT merge handles concurrent moves (FR-012).
 */
export function ShapesLayer({ shapes, doc, draggable }: ShapesLayerProps) {
  const dragRef = (window as unknown as { __shapeDrag__?: DragState }).__shapeDrag__ ?? {
    lastSentAtMs: 0,
  };
  (window as unknown as { __shapeDrag__?: DragState }).__shapeDrag__ = dragRef;

  const onDragMove = (id: string) => (e: Konva.KonvaEventObject<DragEvent>) => {
    if (!doc) return;
    const now = performance.now();
    if (now - dragRef.lastSentAtMs < SHAPE_DRAG_THROTTLE_MS) return;
    dragRef.lastSentAtMs = now;
    writeShapePosition(doc, id, e.target.x(), e.target.y());
  };

  const onDragEnd = (id: string) => (e: Konva.KonvaEventObject<DragEvent>) => {
    if (!doc) return;
    writeShapePosition(doc, id, e.target.x(), e.target.y());
  };

  return (
    <Layer>
      {shapes.map((shape) => {
        if (shape.kind === 'rect') {
          return (
            <Rect
              key={shape.id}
              x={shape.x}
              y={shape.y}
              width={shape.w}
              height={shape.h}
              fill="#fde68a"
              stroke="#b45309"
              strokeWidth={1.5}
              draggable={draggable}
              onDragMove={onDragMove(shape.id)}
              onDragEnd={onDragEnd(shape.id)}
            />
          );
        }
        const radius = Math.max(shape.w, shape.h) / 2;
        return (
          <Circle
            key={shape.id}
            x={shape.x + radius}
            y={shape.y + radius}
            radius={radius}
            fill="#bbf7d0"
            stroke="#047857"
            strokeWidth={1.5}
            draggable={draggable}
            onDragMove={(e) => {
              if (!doc) return;
              const now = performance.now();
              if (now - dragRef.lastSentAtMs < SHAPE_DRAG_THROTTLE_MS) return;
              dragRef.lastSentAtMs = now;
              writeShapePosition(doc, shape.id, e.target.x() - radius, e.target.y() - radius);
            }}
            onDragEnd={(e) => {
              if (!doc) return;
              writeShapePosition(doc, shape.id, e.target.x() - radius, e.target.y() - radius);
            }}
          />
        );
      })}
    </Layer>
  );
}

function writeShapePosition(doc: Y.Doc, id: string, x: number, y: number): void {
  const shapes = doc.getMap<Shape>(Y_KEYS.shapes);
  const prev = shapes.get(id);
  if (!prev) return;
  if (prev.x === x && prev.y === y) return;
  doc.transact(() => {
    shapes.set(id, { ...prev, x, y });
  });
}
