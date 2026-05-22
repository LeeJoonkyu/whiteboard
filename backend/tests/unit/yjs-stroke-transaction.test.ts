import { describe, it, expect } from 'vitest';
import * as Y from 'yjs';
import {
  Y_KEYS,
  type Stroke,
  type StrokePartial,
  DEFAULT_STROKE_STYLE,
} from '@protocol/yjs-doc';

/**
 * Verifies the atomic "commit stroke" pattern used by PenTool:
 *   doc.transact(() => {
 *     strokes.push([final]);
 *     inProgressStrokes.delete(sessionId);
 *   });
 *
 * From an external observer's viewpoint, both effects must land in a single
 * transaction so peers never see a state where the stroke is in neither
 * collection or in both.
 */
describe('Yjs stroke commit transaction', () => {
  function makePartial(id: string): StrokePartial {
    return {
      id,
      points: [
        { x: 0, y: 0, t: 0 },
        { x: 10, y: 10, t: 10 },
      ],
      style: DEFAULT_STROKE_STYLE,
    };
  }

  it('atomically moves an in-progress stroke into the completed list', () => {
    const doc = new Y.Doc();
    const strokes = doc.getArray<Stroke>(Y_KEYS.strokes);
    const inProgress = doc.getMap<StrokePartial>(Y_KEYS.inProgressStrokes);

    inProgress.set('sess-a', makePartial('stroke-1'));
    expect(strokes.length).toBe(0);
    expect(inProgress.size).toBe(1);

    doc.transact(() => {
      const partial = inProgress.get('sess-a');
      if (!partial) throw new Error('expected partial');
      const final: Stroke = { ...partial, authorSessionId: 'sess-a' };
      strokes.push([final]);
      inProgress.delete('sess-a');
    });

    expect(strokes.length).toBe(1);
    expect(inProgress.size).toBe(0);
    expect(strokes.get(0).authorSessionId).toBe('sess-a');
  });

  it('emits both observers within a single transaction', () => {
    const doc = new Y.Doc();
    const strokes = doc.getArray<Stroke>(Y_KEYS.strokes);
    const inProgress = doc.getMap<StrokePartial>(Y_KEYS.inProgressStrokes);

    inProgress.set('sess-a', makePartial('stroke-1'));

    let transactionCount = 0;
    let strokeCallbacks = 0;
    let inProgressCallbacks = 0;
    doc.on('afterTransaction', () => transactionCount++);
    strokes.observe(() => strokeCallbacks++);
    inProgress.observe(() => inProgressCallbacks++);

    doc.transact(() => {
      const partial = inProgress.get('sess-a');
      if (!partial) throw new Error('expected partial');
      strokes.push([{ ...partial, authorSessionId: 'sess-a' }]);
      inProgress.delete('sess-a');
    });

    expect(transactionCount).toBe(1);
    expect(strokeCallbacks).toBe(1);
    expect(inProgressCallbacks).toBe(1);
  });

  it('propagates a single committed stroke to a peer Y.Doc via update messages', () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();

    docA.on('update', (update: Uint8Array) => Y.applyUpdate(docB, update));

    const strokesA = docA.getArray<Stroke>(Y_KEYS.strokes);
    const inProgressA = docA.getMap<StrokePartial>(Y_KEYS.inProgressStrokes);

    docA.transact(() => {
      inProgressA.set('sess-a', makePartial('stroke-1'));
    });

    docA.transact(() => {
      const partial = inProgressA.get('sess-a');
      if (!partial) throw new Error('expected partial');
      strokesA.push([{ ...partial, authorSessionId: 'sess-a' }]);
      inProgressA.delete('sess-a');
    });

    const strokesB = docB.getArray<Stroke>(Y_KEYS.strokes);
    const inProgressB = docB.getMap<StrokePartial>(Y_KEYS.inProgressStrokes);
    expect(strokesB.length).toBe(1);
    expect(inProgressB.size).toBe(0);
    expect(strokesB.get(0).id).toBe('stroke-1');
  });
});
