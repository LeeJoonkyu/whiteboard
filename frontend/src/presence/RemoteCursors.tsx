import { Layer, Group, Circle, Text } from 'react-konva';
import type { RemoteSessionSummary } from '@protocol/socket-events';

export interface RemoteCursorsProps {
  peers: RemoteSessionSummary[];
}

/**
 * Renders one cursor (circle + nickname label) per remote session that has a known cursor.
 * Mounted as a Konva Layer on top of the canvas content.
 */
export function RemoteCursors({ peers }: RemoteCursorsProps) {
  return (
    <Layer listening={false}>
      {peers.map((peer) =>
        peer.cursor ? (
          <Group key={peer.sessionId} x={peer.cursor.x} y={peer.cursor.y}>
            <Circle radius={6} fill="#3b82f6" opacity={0.9} />
            <Text
              x={10}
              y={-6}
              text={peer.nickname}
              fontSize={12}
              fill="#1e3a8a"
              padding={2}
            />
          </Group>
        ) : null
      )}
    </Layer>
  );
}
