import { randomUUID } from 'node:crypto';
import { describe, it, expect, vi } from 'vitest';
import { fromEditor, toEditor } from '../client/portal/learning-editor';
import { LearningSession, empty } from '../client/portal/learning-session';
import { learningContent } from '../shared/learning';
const blocks = learningContent.parse({
  ...empty(),
  title: 'Test',
  blocks: [
    {
      type: 'heading',
      level: 3,
      content: [
        { text: 'Título', marks: ['bold', 'italic', 'underline'], href: 'https://example.org/doc' },
      ],
    },
    { type: 'orderedList', items: [[], [{ text: 'Dos' }]] },
    { type: 'bulletList', items: [[{ text: 'Tres' }]] },
    { type: 'paragraph', content: [] },
  ],
}).blocks;
describe('authoring boundaries', () => {
  it('round trips blocks, links, marks, lists and empty documents', () => {
    expect(fromEditor(toEditor(blocks))).toEqual(blocks);
    expect(fromEditor(toEditor([]))).toEqual([]);
  });
  it('rejects unsupported nodes and nested lists', () => {
    expect(() => fromEditor({ type: 'doc', content: [{ type: 'image' }] })).toThrow();
    expect(() =>
      fromEditor({
        type: 'doc',
        content: [
          {
            type: 'bulletList',
            content: [{ type: 'listItem', content: [{ type: 'bulletList' }] }],
          },
        ],
      }),
    ).toThrow();
  });
  it('splits merged long text without dropping characters', () => {
    const text = 'á'.repeat(21000);
    const result = fromEditor({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
    });
    expect(result).toEqual([
      {
        type: 'paragraph',
        content: [
          { text: text.slice(0, 20000), marks: [] },
          { text: text.slice(20000), marks: [] },
        ],
      },
    ]);
  });
  const row = {
    activity: 1,
    id: randomUUID(),
    revision: 1,
    number: 1,
    publishedVersion: null,
    blocked: false,
    deleted: false,
    version: 1,
    changed: true,
  };
  it('freezes a creation and keeps edits made in flight', async () => {
    let finish!: (v: unknown) => void;
    const send = vi.fn(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const s = new LearningSession(1, send, () => {});
    s.edit({ ...empty(), title: 'First' });
    const writing = s.run('publish');
    s.edit({ ...empty(), title: 'Second' });
    await s.run('save');
    finish(row);
    await writing;
    expect(send).toHaveBeenCalledTimes(1);
    expect(s.confirmed.title).toBe('First');
    expect(s.draft.title).toBe('Second');
    expect(s.dirty).toBe(true);
  });
  it('reconciles ambiguous creation and retries only the original intent', async () => {
    const send = vi
      .fn()
      .mockRejectedValueOnce(Error('disconnect'))
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(row);
    const s = new LearningSession(1, send, () => {});
    s.edit({ ...empty(), title: 'Class' });
    await s.run('save');
    expect(s.pending).toBeDefined();
    s.edit({ ...empty(), title: 'Later' });
    await s.run('resolve');
    expect(send.mock.calls[3]).toEqual(send.mock.calls[0]);
    expect(s.draft.title).toBe('Later');
    expect(s.confirmed.title).toBe('Class');
  });
  it.each(['save', 'publish', 'withdraw'] as const)(
    'reconciles %s after loss of the committed response',
    async (action) => {
      const confirmed = { ...empty(), title: 'First' };
      const receipt = { ...row, revision: 2, publishedVersion: action === 'publish' ? 1 : null };
      const send = vi
        .fn()
        .mockRejectedValueOnce(Error('connection closed'))
        .mockResolvedValueOnce(receipt);
      const session = new LearningSession(1, send, () => {}, { ...row, draft: confirmed });
      if (action === 'save') session.edit({ ...confirmed, title: 'Second' });
      await session.run(action);
      expect(send.mock.calls.map((call) => call[0])).toEqual(['class' + action, 'classreceipt']);
      expect(send.mock.calls[0][1].operation).toBe(send.mock.calls[1][1].operation);
      expect(session.row?.revision).toBe(2);
      expect(session.pending).toBeUndefined();
    },
  );
  it.each(['create', 'save', 'publish', 'withdraw'] as const)(
    'preserves the uncertain %s after a rejected replay until a receipt arrives',
    async (kind) => {
      const draft = { ...empty(), title: 'Initial' };
      const send = vi
        .fn()
        .mockRejectedValueOnce(Error('timeout'))
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null)
        .mockRejectedValueOnce({ status: 429 })
        .mockResolvedValueOnce({ ...row, revision: kind === 'create' ? 1 : 2 });
      const session = new LearningSession(
        1,
        send,
        () => {},
        kind === 'create' ? undefined : { ...row, draft },
      );
      if (kind === 'save' || kind === 'create') session.edit({ ...draft, title: 'Submitted' });
      await session.run(kind === 'create' ? 'save' : kind);
      const intent = session.pending;
      expect(intent?.mutation.kind).toBe(kind);
      session.edit({ ...draft, title: 'Later' });
      await session.run('resolve');
      expect(session.pending).toBe(intent);
      expect(send.mock.calls[3]).toEqual(send.mock.calls[0]);
      await session.run('save');
      expect(send).toHaveBeenCalledTimes(4);
      await session.run('resolve');
      expect(session.pending).toBeUndefined();
      expect(session.draft.title).toBe('Later');
      expect(send.mock.calls[4]).toEqual(send.mock.calls[1]);
    },
  );
  it('ignores a receipt arriving after context disposal', async () => {
    let finish!: (value: unknown) => void;
    const send = vi.fn(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const session = new LearningSession(1, send, () => {});
    session.edit({ ...empty(), title: 'Private' });
    const running = session.run('save');
    session.close();
    finish(row);
    await running;
    expect(session.row).toBeUndefined();
    expect(session.draft.title).toBe('');
  });
  it('preserves a conflicting draft and suppresses further writes', async () => {
    const send = vi.fn().mockRejectedValue({ status: 409 });
    const s = new LearningSession(1, send, () => {}, {
      ...row,
      draft: { ...empty(), title: 'First' },
    });
    s.edit({ ...s.draft, title: 'Mine' });
    await s.run('save');
    await s.run('publish');
    expect(s.conflict).toBe(true);
    expect(s.draft.title).toBe('Mine');
    expect(send).toHaveBeenCalledTimes(1);
  });
});
