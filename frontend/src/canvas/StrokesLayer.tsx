import { Layer, Line } from 'react-konva';
import type { StrokesState } from './yjs-binding';

export interface StrokesLayerProps {
  state: StrokesState;
}

/**
 * Renders completed strokes plus any in-progress strokes from peers
 * (and self, mid-draw) as Konva Lines.
 */
export function StrokesLayer({ state }: StrokesLayerProps) {
  return (
    <Layer listening={false}>
      {state.completed.map((stroke) => (
        <Line
          key={stroke.id}
          points={pointsToFlat(stroke.points)}
          stroke={stroke.style.color}
          strokeWidth={stroke.style.width}
          tension={0.3}
          lineCap="round"
          lineJoin="round"
        />
      ))}
      {state.inProgress.map(({ sessionId, partial }) => (
        <Line
          key={`ip-${sessionId}`}
          points={pointsToFlat(partial.points)}
          stroke={partial.style.color}
          strokeWidth={partial.style.width}
          tension={0.3}
          lineCap="round"
          lineJoin="round"
          opacity={0.8}
        />
      ))}
    </Layer>
  );
}

function pointsToFlat(points: ReadonlyArray<{ x: number; y: number }>): number[] {
  const out: number[] = [];
  for (const p of points) {
    out.push(p.x, p.y);
  }
  return out;
}
