import { useCallback } from 'react';
import { nanoid } from 'nanoid';
import * as Y from 'yjs';
import { Y_KEYS, type StickyNote } from '@protocol/yjs-doc';

const DEFAULT_W = 180;
const DEFAULT_H = 140;

export interface StickyToolHandles {
  /** Returns the new note id so the caller can immediately enter edit mode. */
  onPointerDown: (x: number, y: number) => string | null;
}

export interface StickyToolOptions {
  doc: Y.Doc | null;
  sessionId: string | null;
  active: boolean;
}

export function useStickyTool({ doc, sessionId, active }: StickyToolOptions): StickyToolHandles {
  const onPointerDown = useCallback(
    (x: number, y: number): string | null => {
      if (!doc || !sessionId || !active) return null;
      const id = nanoid();
      const note: StickyNote = {
        x: x - DEFAULT_W / 2,
        y: y - DEFAULT_H / 2,
        w: DEFAULT_W,
        h: DEFAULT_H,
        text: '',
        authorSessionId: sessionId,
      };
      const notes = doc.getMap<StickyNote>(Y_KEYS.stickyNotes);
      doc.transact(() => {
        notes.set(id, note);
      });
      return id;
    },
    [doc, sessionId, active]
  );

  return { onPointerDown };
}
