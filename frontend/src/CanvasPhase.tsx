import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Layer, Rect } from 'react-konva';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import type Konva from 'konva';
import { Y_DOC_NAME, Y_WEBSOCKET_PATH } from '@protocol/yjs-doc';
import type { ShapeKind } from '@protocol/yjs-doc';
import { type ToolId } from './ui/Toolbar';
import { CanvasHeader } from './ui/CanvasHeader';
import { Stage } from './canvas/Stage';
import { StrokesLayer } from './canvas/StrokesLayer';
import { ShapesLayer } from './canvas/ShapesLayer';
import { StickyLayer } from './canvas/StickyLayer';
import { StickyEditOverlay } from './canvas/StickyEditOverlay';
import { useStrokes, useShapes, useStickyNotes } from './canvas/yjs-binding';
import { RemoteCursors } from './presence/RemoteCursors';
import { usePresence } from './presence/usePresence';
import { usePenTool } from './tools/PenTool';
import { useShapeTool } from './tools/ShapeTool';
import { useStickyTool } from './tools/StickyTool';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL ?? 'http://localhost:3001';
const CURSOR_THROTTLE_MS = 50;
const HEADER_HEIGHT = 48;

function toWsUrl(httpUrl: string): string {
  if (httpUrl.startsWith('https://')) return 'wss://' + httpUrl.slice('https://'.length);
  if (httpUrl.startsWith('http://')) return 'ws://' + httpUrl.slice('http://'.length);
  return httpUrl;
}

export interface CanvasPhaseProps {
  nickname: string;
}

export function CanvasPhase({ nickname }: CanvasPhaseProps) {
  const { status, selfSessionId, peers, sendCursor } = usePresence(BACKEND_URL, nickname);
  const [doc, setDoc] = useState<Y.Doc | null>(null);
  const [selectedTool, setSelectedTool] = useState<ToolId>('pen');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [size, setSize] = useState(() => ({
    width: window.innerWidth,
    height: window.innerHeight - HEADER_HEIGHT,
  }));
  const lastCursorSentRef = useRef<number>(0);

  useEffect(() => {
    const updateSize = () =>
      setSize({ width: window.innerWidth, height: window.innerHeight - HEADER_HEIGHT });
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  // Y.Doc + y-websocket provider lifecycle
  useEffect(() => {
    const newDoc = new Y.Doc();
    const wsBase = `${toWsUrl(BACKEND_URL)}${Y_WEBSOCKET_PATH}`;
    const provider = new WebsocketProvider(wsBase, Y_DOC_NAME, newDoc, { connect: true });
    setDoc(newDoc);
    return () => {
      provider.destroy();
      newDoc.destroy();
      setDoc(null);
    };
  }, []);

  const peerList = useMemo(() => Array.from(peers.values()), [peers]);
  const strokesState = useStrokes(doc);
  const shapesState = useShapes(doc);
  const stickyNotes = useStickyNotes(doc);

  const pen = usePenTool({
    doc,
    sessionId: selfSessionId,
    active: selectedTool === 'pen' && status === 'online',
  });

  const shapeKind: ShapeKind | null =
    selectedTool === 'rect' ? 'rect' : selectedTool === 'circle' ? 'circle' : null;
  const shape = useShapeTool({
    doc,
    sessionId: selfSessionId,
    kind: shapeKind,
    active: status === 'online',
  });
  const sticky = useStickyTool({
    doc,
    sessionId: selfSessionId,
    active: selectedTool === 'sticky' && status === 'online',
  });

  // Drop edit mode if tool switches away from sticky.
  useEffect(() => {
    if (selectedTool !== 'sticky') setEditingNoteId(null);
  }, [selectedTool]);

  const editingNote = useMemo(
    () => stickyNotes.find((n) => n.id === editingNoteId) ?? null,
    [stickyNotes, editingNoteId]
  );

  const handleMouseMove = useCallback(
    (e: Konva.KonvaEventObject<MouseEvent>) => {
      const stage = e.target.getStage();
      if (!stage) return;
      const pos = stage.getPointerPosition();
      if (!pos) return;

      const now = performance.now();
      if (now - lastCursorSentRef.current >= CURSOR_THROTTLE_MS) {
        lastCursorSentRef.current = now;
        sendCursor(pos.x, pos.y);
      }

      if (selectedTool === 'pen') pen.onPointerMove(pos.x, pos.y);
    },
    [pen, selectedTool, sendCursor]
  );

  const handleMouseDown = useCallback(
    (e: Konva.KonvaEventObject<MouseEvent>) => {
      const stage = e.target.getStage();
      if (!stage) return;
      const pos = stage.getPointerPosition();
      if (!pos) return;
      if (selectedTool === 'pen') {
        pen.onPointerDown(pos.x, pos.y);
        return;
      }
      // Shape / sticky add only on direct stage clicks (not on existing objects).
      if ((selectedTool === 'rect' || selectedTool === 'circle') && e.target === stage) {
        shape.onPointerDown(pos.x, pos.y);
        return;
      }
      if (selectedTool === 'sticky' && e.target === stage) {
        const id = sticky.onPointerDown(pos.x, pos.y);
        if (id) setEditingNoteId(id);
      }
    },
    [pen, shape, sticky, selectedTool]
  );

  const handleMouseUp = useCallback(() => {
    if (selectedTool === 'pen') pen.onPointerUp();
  }, [pen, selectedTool]);

  return (
    <div className="app app--canvas">
      <CanvasHeader
        height={HEADER_HEIGHT}
        nickname={nickname}
        status={status}
        selectedTool={selectedTool}
        onSelectTool={setSelectedTool}
        peerCount={peerList.length}
        strokesCount={strokesState.completed.length}
        shapesCount={shapesState.length}
        notesCount={stickyNotes.length}
        editingNoteId={editingNoteId}
      />
      <ul data-testid="notes-debug" hidden>
        {stickyNotes.map((n) => (
          <li key={n.id} data-note-id={n.id} data-note-text={n.text}>
            {n.text}
          </li>
        ))}
      </ul>
      <Stage
        width={size.width}
        height={size.height}
        onMouseMove={handleMouseMove}
        onMouseDown={handleMouseDown}
        onMouseUp={handleMouseUp}
      >
        <Layer listening={false}>
          <Rect x={0} y={0} width={size.width} height={size.height} fill="#fafafa" />
        </Layer>
        <StrokesLayer state={strokesState} />
        <ShapesLayer
          shapes={shapesState}
          doc={doc}
          draggable={selectedTool === 'rect' || selectedTool === 'circle'}
        />
        <StickyLayer
          notes={stickyNotes}
          doc={doc}
          active={selectedTool === 'sticky'}
          editingId={editingNoteId}
          onRequestEdit={(id) => setEditingNoteId(id)}
        />
        <RemoteCursors peers={peerList} />
      </Stage>
      {editingNote && (
        <StickyEditOverlay
          note={editingNote}
          offsetY={HEADER_HEIGHT}
          doc={doc}
          onClose={() => setEditingNoteId(null)}
        />
      )}
    </div>
  );
}
