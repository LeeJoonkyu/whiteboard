import { Layer, Group, Rect, Text } from 'react-konva';
import type Konva from 'konva';
import * as Y from 'yjs';
import { Y_KEYS, type StickyNote } from '@protocol/yjs-doc';
import type { StickyNoteWithId } from './yjs-binding';

const DRAG_THROTTLE_MS = 50;

export interface StickyLayerProps {
  notes: StickyNoteWithId[];
  doc: Y.Doc | null;
  /** True while sticky tool is selected (enables drag + edit-on-click). */
  active: boolean;
  /** When set, hides Konva text for that note so the HTML overlay can edit. */
  editingId: string | null;
  onRequestEdit: (id: string) => void;
}

interface DragState {
  lastSentAtMs: number;
}

export function StickyLayer({
  notes,
  doc,
  active,
  editingId,
  onRequestEdit,
}: StickyLayerProps) {
  const dragRef = (window as unknown as { __stickyDrag__?: DragState }).__stickyDrag__ ?? {
    lastSentAtMs: 0,
  };
  (window as unknown as { __stickyDrag__?: DragState }).__stickyDrag__ = dragRef;

  const handleDragMove = (id: string) => (e: Konva.KonvaEventObject<DragEvent>) => {
    if (!doc) return;
    const now = performance.now();
    if (now - dragRef.lastSentAtMs < DRAG_THROTTLE_MS) return;
    dragRef.lastSentAtMs = now;
    writeNotePosition(doc, id, e.target.x(), e.target.y());
  };

  const handleDragEnd = (id: string) => (e: Konva.KonvaEventObject<DragEvent>) => {
    if (!doc) return;
    writeNotePosition(doc, id, e.target.x(), e.target.y());
  };

  return (
    <Layer>
      {notes.map((note) => (
        <Group
          key={note.id}
          x={note.x}
          y={note.y}
          draggable={active}
          onClick={() => {
            if (active) onRequestEdit(note.id);
          }}
          onTap={() => {
            if (active) onRequestEdit(note.id);
          }}
          onDragMove={handleDragMove(note.id)}
          onDragEnd={handleDragEnd(note.id)}
        >
          <Rect
            width={note.w}
            height={note.h}
            fill="#fef08a"
            stroke="#854d0e"
            strokeWidth={1}
            cornerRadius={6}
            shadowBlur={4}
            shadowOpacity={0.15}
          />
          {editingId !== note.id && (
            <Text
              x={10}
              y={10}
              width={note.w - 20}
              height={note.h - 20}
              text={note.text}
              fontSize={14}
              fill="#1f2937"
              wrap="word"
              listening={false}
            />
          )}
        </Group>
      ))}
    </Layer>
  );
}

function writeNotePosition(doc: Y.Doc, id: string, x: number, y: number): void {
  const notes = doc.getMap<StickyNote>(Y_KEYS.stickyNotes);
  const prev = notes.get(id);
  if (!prev) return;
  if (prev.x === x && prev.y === y) return;
  doc.transact(() => {
    notes.set(id, { ...prev, x, y });
  });
}
