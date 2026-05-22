export type ToolId = 'pen' | 'rect' | 'circle' | 'sticky';

export interface ToolbarProps {
  selected: ToolId;
  onSelect: (tool: ToolId) => void;
}

interface ToolDef {
  id: ToolId;
  label: string;
  disabled?: boolean;
}

const TOOLS: ToolDef[] = [
  { id: 'pen', label: '펜' },
  { id: 'rect', label: '사각형' },
  { id: 'circle', label: '원형' },
  { id: 'sticky', label: '포스트잇' },
];

export function Toolbar({ selected, onSelect }: ToolbarProps) {
  return (
    <nav
      aria-label="도구"
      style={{ display: 'flex', gap: 4, padding: '4px 8px', borderRight: '1px solid #eee' }}
    >
      {TOOLS.map((tool) => (
        <button
          key={tool.id}
          type="button"
          onClick={() => onSelect(tool.id)}
          disabled={tool.disabled}
          aria-pressed={selected === tool.id}
          data-testid={`tool-${tool.id}`}
          style={{
            padding: '4px 10px',
            borderRadius: 4,
            border: selected === tool.id ? '2px solid #2563eb' : '1px solid #d1d5db',
            background: selected === tool.id ? '#dbeafe' : '#fff',
            cursor: tool.disabled ? 'not-allowed' : 'pointer',
            opacity: tool.disabled ? 0.5 : 1,
          }}
        >
          {tool.label}
        </button>
      ))}
    </nav>
  );
}
