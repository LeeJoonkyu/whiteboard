import { Toolbar, type ToolId } from './Toolbar';

export interface CanvasHeaderProps {
  height: number;
  nickname: string;
  status: string;
  selectedTool: ToolId;
  onSelectTool: (tool: ToolId) => void;
  peerCount: number;
  strokesCount: number;
  shapesCount: number;
  notesCount: number;
  editingNoteId: string | null;
}

export function CanvasHeader({
  height,
  nickname,
  status,
  selectedTool,
  onSelectTool,
  peerCount,
  strokesCount,
  shapesCount,
  notesCount,
  editingNoteId,
}: CanvasHeaderProps) {
  return (
    <header
      style={{
        padding: '4px 16px',
        borderBottom: '1px solid #eee',
        height,
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        gap: 12,
      }}
    >
      <strong>Whiteboard</strong>
      <span data-testid="self-nickname">{nickname}</span>
      <Toolbar selected={selectedTool} onSelect={onSelectTool} />
      <span style={{ marginLeft: 'auto', display: 'flex', gap: 12 }}>
        <span data-testid="status">{status}</span>
        <span data-testid="peer-count">peers: {peerCount}</span>
        <span data-testid="strokes-count">strokes: {strokesCount}</span>
        <span data-testid="shapes-count">shapes: {shapesCount}</span>
        <span data-testid="notes-count">notes: {notesCount}</span>
        <span data-testid="editing-id" hidden>
          {editingNoteId ?? ''}
        </span>
      </span>
    </header>
  );
}
