import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import * as Y from 'yjs';
import { Y_KEYS, type StickyNote } from '@protocol/yjs-doc';
import type { StickyNoteWithId } from './yjs-binding';

const MAX_TEXT_LENGTH = 5000;

export interface StickyEditOverlayProps {
  note: StickyNoteWithId;
  /** Pixel offset of the canvas top-left relative to the page (header height etc). */
  offsetY: number;
  doc: Y.Doc | null;
  onClose: () => void;
}

/**
 * HTML textarea overlaid on top of the Konva canvas at the sticky note's
 * coordinates. Konva can't host editable text natively, so this overlay
 * handles input.
 *
 * Persistence model: every keystroke writes to Y.Map immediately, so text
 * is never lost no matter how the overlay closes (tool switch, click-out,
 * disconnect, etc.). Esc / Cmd+Enter just close the overlay; they don't
 * "save" — saving already happened on each change.
 */
export function StickyEditOverlay({ note, offsetY, doc, onClose }: StickyEditOverlayProps) {
  const [text, setText] = useState(note.text);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Pull in remote edits to this note (e.g. another tab edited the same note).
  // Skipped while the user is typing locally — onChange already aligned text
  // with note.text on the same render.
  useEffect(() => {
    setText(note.text);
  }, [note.id, note.text]);

  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  }, [note.id]);

  const writeText = (next: string): void => {
    if (!doc) return;
    const trimmed = next.length > MAX_TEXT_LENGTH ? next.slice(0, MAX_TEXT_LENGTH) : next;
    const notes = doc.getMap<StickyNote>(Y_KEYS.stickyNotes);
    const prev = notes.get(note.id);
    if (!prev) return;
    if (prev.text === trimmed) return;
    doc.transact(() => {
      notes.set(note.id, { ...prev, text: trimmed });
    });
  };

  const handleChange = (e: ChangeEvent<HTMLTextAreaElement>): void => {
    setText(e.target.value);
    writeText(e.target.value);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <textarea
      ref={textareaRef}
      data-testid="sticky-textarea"
      data-note-id={note.id}
      value={text}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
      maxLength={MAX_TEXT_LENGTH}
      style={{
        position: 'absolute',
        left: note.x + 10,
        top: note.y + 10 + offsetY,
        width: note.w - 22,
        height: note.h - 22,
        padding: 0,
        background: 'transparent',
        border: 'none',
        outline: 'none',
        resize: 'none',
        fontFamily: 'inherit',
        fontSize: 14,
        lineHeight: '1.3',
        color: '#1f2937',
        zIndex: 10,
      }}
    />
  );
}
