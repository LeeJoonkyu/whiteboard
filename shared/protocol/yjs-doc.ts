export const Y_DOC_NAME = 'whiteboard';
export const Y_WEBSOCKET_PATH = '/yjs';

export const Y_KEYS = {
  strokes: 'strokes',
  inProgressStrokes: 'inProgressStrokes',
  shapes: 'shapes',
  stickyNotes: 'stickyNotes',
} as const;

export interface StrokePoint {
  x: number;
  y: number;
  t: number;
}

export interface StrokeStyle {
  color: string;
  width: number;
}

export interface Stroke {
  id: string;
  authorSessionId: string;
  points: StrokePoint[];
  style: StrokeStyle;
}

export interface StrokePartial {
  id: string;
  points: StrokePoint[];
  style: StrokeStyle;
}

export type ShapeKind = 'rect' | 'circle';

export interface Shape {
  kind: ShapeKind;
  x: number;
  y: number;
  w: number;
  h: number;
  authorSessionId: string;
}

export interface StickyNote {
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  authorSessionId: string;
}

export const DEFAULT_STROKE_STYLE: StrokeStyle = {
  color: '#111111',
  width: 2,
};
