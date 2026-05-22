import { useEffect, useState } from 'react';
import * as Y from 'yjs';
import {
  Y_KEYS,
  type Stroke,
  type StrokePartial,
  type Shape,
  type StickyNote,
} from '@protocol/yjs-doc';

export interface InProgressEntry {
  sessionId: string;
  partial: StrokePartial;
}

export interface StrokesState {
  completed: Stroke[];
  inProgress: InProgressEntry[];
}

const EMPTY_STATE: StrokesState = { completed: [], inProgress: [] };

export function readStrokesState(doc: Y.Doc): StrokesState {
  const strokes = doc.getArray<Stroke>(Y_KEYS.strokes);
  const inProgress = doc.getMap<StrokePartial>(Y_KEYS.inProgressStrokes);
  const inProgressEntries: InProgressEntry[] = [];
  inProgress.forEach((value, key) => {
    inProgressEntries.push({ sessionId: key, partial: value });
  });
  return { completed: strokes.toArray(), inProgress: inProgressEntries };
}

export function useStrokes(doc: Y.Doc | null): StrokesState {
  const [state, setState] = useState<StrokesState>(EMPTY_STATE);

  useEffect(() => {
    if (!doc) {
      setState(EMPTY_STATE);
      return;
    }
    const strokes = doc.getArray<Stroke>(Y_KEYS.strokes);
    const inProgress = doc.getMap<StrokePartial>(Y_KEYS.inProgressStrokes);

    const update = () => setState(readStrokesState(doc));
    update();

    strokes.observe(update);
    inProgress.observe(update);
    return () => {
      strokes.unobserve(update);
      inProgress.unobserve(update);
    };
  }, [doc]);

  return state;
}

export interface ShapeWithId extends Shape {
  id: string;
}

export function readShapesState(doc: Y.Doc): ShapeWithId[] {
  const shapes = doc.getMap<Shape>(Y_KEYS.shapes);
  const out: ShapeWithId[] = [];
  shapes.forEach((value, key) => {
    out.push({ id: key, ...value });
  });
  return out;
}

export function useShapes(doc: Y.Doc | null): ShapeWithId[] {
  const [state, setState] = useState<ShapeWithId[]>([]);

  useEffect(() => {
    if (!doc) {
      setState([]);
      return;
    }
    const shapes = doc.getMap<Shape>(Y_KEYS.shapes);
    const update = () => setState(readShapesState(doc));
    update();
    shapes.observe(update);
    return () => shapes.unobserve(update);
  }, [doc]);

  return state;
}

export interface StickyNoteWithId extends StickyNote {
  id: string;
}

export function readStickyNotesState(doc: Y.Doc): StickyNoteWithId[] {
  const notes = doc.getMap<StickyNote>(Y_KEYS.stickyNotes);
  const out: StickyNoteWithId[] = [];
  notes.forEach((value, key) => {
    out.push({ id: key, ...value });
  });
  return out;
}

export function useStickyNotes(doc: Y.Doc | null): StickyNoteWithId[] {
  const [state, setState] = useState<StickyNoteWithId[]>([]);

  useEffect(() => {
    if (!doc) {
      setState([]);
      return;
    }
    const notes = doc.getMap<StickyNote>(Y_KEYS.stickyNotes);
    const update = () => setState(readStickyNotesState(doc));
    update();
    notes.observe(update);
    return () => notes.unobserve(update);
  }, [doc]);

  return state;
}
