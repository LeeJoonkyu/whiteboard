import type { ReactNode, CSSProperties } from 'react';
import { Stage as KonvaStage } from 'react-konva';
import type Konva from 'konva';

export interface StageProps {
  width: number;
  height: number;
  onMouseMove?: (e: Konva.KonvaEventObject<MouseEvent>) => void;
  onMouseDown?: (e: Konva.KonvaEventObject<MouseEvent>) => void;
  onMouseUp?: (e: Konva.KonvaEventObject<MouseEvent>) => void;
  style?: CSSProperties;
  children?: ReactNode;
}

/**
 * Thin wrapper around Konva's Stage so the canvas layer composition
 * lives in one place (background → strokes → cursors). US3 / US4 will add
 * more layers as children.
 */
export function Stage({
  width,
  height,
  onMouseMove,
  onMouseDown,
  onMouseUp,
  style,
  children,
}: StageProps) {
  return (
    <KonvaStage
      width={width}
      height={height}
      onMouseMove={onMouseMove}
      onMouseDown={onMouseDown}
      onMouseUp={onMouseUp}
      style={{ background: '#fafafa', cursor: 'crosshair', ...style }}
    >
      {children}
    </KonvaStage>
  );
}
