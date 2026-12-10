import { randomUUID } from 'node:crypto';
import { describe, it, expect, vi } from 'vitest';
import { fromEditor, toEditor } from '../client/portal/learning-editor';
import { LearningSession, empty, normalizeLearningUrl } from '../client/portal/learning-session';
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
  it.each([
    ['zepelinmultimedia.com.ar', 'https://zepelinmultimedia.com.ar'],
    ['example.org/manual?a=1#parte', 'https://example.org/manual?a=1#parte'],
    ['https://example.org/manual?a=1#parte', 'https://example.org/manual?a=1#parte'],
    ['http://example.org', undefined],
    ['javascript:alert(1)', undefined],
    ['//example.org', undefined],
    ['example.org@evil.test', undefined],
    ['example.org' + String.fromCharCode(92) + 'x', undefined],
  ])('normalizes or rejects %s', (input, expected) => {
    expect(normalizeLearningUrl(input)).toBe(expected);
  });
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
  const registered =
    (send: (action: string, body: unknown) => Promise<unknown>) =>
    (action: string, body: unknown) =>
      action === 'classregister'
        ? Promise.resolve({ state: 'pending', executable: true })
        : send(action, body);
  it('recovers a lost registration without executing before acknowledgement', async () => {
    const send = vi
      .fn()
      .mockRejectedValueOnce(Error('lost'))
      .mockResolvedValueOnce({ state: 'pending', executable: true })
      .mockResolvedValueOnce({ state: 'pending', executable: true })
      .mockResolvedValueOnce({ state: 'pending', executable: true })
      .mockResolvedValueOnce(row);
    const session = new LearningSession(1, send, () => {});
    session.edit({ ...empty(), title: 'First' });
    await session.run('save');
    expect(send.mock.calls.map((c) => c[0])).toEqual(['classregister', 'classresolve']);
    const intent = session.pending;
    await session.run('resolve');
    expect(send.mock.calls.map((c) => c[0])).toEqual([
      'classregister',
      'classresolve',
      'classresolve',
      'classregister',
      'classcreate',
    ]);
    expect(send.mock.calls.every((c) => c[1] === intent)).toBe(true);
    expect(session.pending).toBeUndefined();
  });
  it('keeps a pending save and draft across rotation without publishing', async () => {
    const send = vi.fn().mockResolvedValue({ state: 'pending', executable: false });
    const session = new LearningSession(1, send, () => {}, {
      ...row,
      draft: { ...empty(), title: 'Previous' },
    });
    session.edit({ ...empty(), title: 'Edited' });
    await session.run('publish');
    expect(session.pending?.mutation.kind).toBe('save');
    expect(session.draft.title).toBe('Edited');
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('settles a rejected first execution only after confirmed cancellation', async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({ state: 'pending', executable: true })
      .mockRejectedValueOnce({ status: 429 })
      .mockResolvedValueOnce({ state: 'cancelled' });
    const session = new LearningSession(1, send, () => {});
    session.edit({ ...empty(), title: 'Keep' });
    await session.run('save');
    expect(send.mock.calls.map((c) => c[0])).toEqual([
      'classregister',
      'classcreate',
      'classcancel',
    ]);
    expect(session.pending).toBeUndefined();
    expect(session.canAutosave).toBe(false);
  });
  it('keeps a retry rejection uncertain and releases only after cancellation', async () => {
    const send = vi
      .fn()
      .mockRejectedValueOnce(Error('lost'))
      .mockResolvedValueOnce({ state: 'unknown' })
      .mockResolvedValueOnce({ state: 'unknown' })
      .mockRejectedValueOnce({ status: 429 })
      .mockResolvedValueOnce({ state: 'cancelled' });
    const session = new LearningSession(1, send, () => {});
    session.edit({ ...empty(), title: 'Keep' });
    await session.run('save');
    const intent = session.pending;
    await session.run('resolve');
    expect(session.pending).toBe(intent);
    await session.run('cancel');
    expect(session.pending).toBeUndefined();
    expect(session.draft.title).toBe('Keep');
    expect(session.canAutosave).toBe(false);
  });
  it('releases a definitive first registration rejection without autosave loops', async () => {
    const send = vi.fn().mockRejectedValue({ status: 429 });
    const session = new LearningSession(1, send, () => {});
    session.edit({ ...empty(), title: 'Keep' });
    await session.run('save');
    expect(send).toHaveBeenCalledTimes(1);
    expect(session.pending).toBeUndefined();
    expect(session.canAutosave).toBe(false);
  });
  it('freezes a creation and keeps edits made in flight', async () => {
    let finish!: (v: unknown) => void;
    const send = vi.fn(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const s = new LearningSession(1, registered(send), () => {});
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
      .mockResolvedValueOnce({ state: 'unknown' })
      .mockResolvedValueOnce({ state: 'unknown' })
      .mockResolvedValueOnce(row);
    const s = new LearningSession(1, registered(send), () => {});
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
        .mockResolvedValueOnce({ state: 'confirmed', result: receipt });
      const session = new LearningSession(1, registered(send), () => {}, {
        ...row,
        draft: confirmed,
      });
      if (action === 'save') session.edit({ ...confirmed, title: 'Second' });
      await session.run(action);
      expect(send.mock.calls.map((call) => call[0])).toEqual(['class' + action, 'classresolve']);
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
        .mockResolvedValueOnce({ state: 'unknown' })
        .mockResolvedValueOnce({ state: 'unknown' })
        .mockRejectedValueOnce({ status: 429 })
        .mockResolvedValueOnce({
          state: 'confirmed',
          result: { ...row, revision: kind === 'create' ? 1 : 2 },
        });
      const session = new LearningSession(
        1,
        registered(send),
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
  it('retains the exact intent across replay conflict until locked evidence makes it obsolete', async () => {
    const send = vi
      .fn()
      .mockRejectedValueOnce(Error('timeout'))
      .mockResolvedValueOnce({ state: 'unknown' })
      .mockResolvedValueOnce({ state: 'unknown' })
      .mockRejectedValueOnce({ status: 409 })
      .mockResolvedValueOnce({ state: 'obsolete' });
    const session = new LearningSession(1, registered(send), () => {}, {
      ...row,
      draft: { ...empty(), title: 'Original' },
    });
    session.edit({ ...empty(), title: 'Mine' });
    await session.run('save');
    const intent = session.pending;
    await session.run('resolve');
    expect(session.pending).toBe(intent);
    expect(session.protected).toBe(true);
    await session.run('verify');
    expect(send.mock.calls[4]).toEqual(['classresolve', intent]);
    expect(session.pending).toBeUndefined();
    expect(session.conflict).toBe(true);
    expect(session.draft.title).toBe('Mine');
    expect(session.canAutosave).toBe(false);
  });
  it('never executes after disposal during registration', async () => {
    const send = vi.fn(async () => ({ state: 'pending', executable: true }));
    const session = new LearningSession(1, send, () => {});
    session.edit({ ...empty(), title: 'Private' });
    const running = session.run('save');
    session.close();
    await running;
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('ignores a receipt arriving after context disposal', async () => {
    let finish!: (value: unknown) => void;
    const send = vi.fn(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const session = new LearningSession(1, registered(send), () => {});
    session.edit({ ...empty(), title: 'Private' });
    const running = session.run('save');
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    session.close();
    finish(row);
    await running;
    expect(session.row).toBeUndefined();
    expect(session.draft.title).toBe('');
  });
  it('preserves a conflicting draft and suppresses further writes', async () => {
    const send = vi
      .fn()
      .mockRejectedValueOnce({ status: 409 })
      .mockResolvedValueOnce({ state: 'obsolete' });
    const s = new LearningSession(1, registered(send), () => {}, {
      ...row,
      draft: { ...empty(), title: 'First' },
    });
    s.edit({ ...s.draft, title: 'Mine' });
    await s.run('save');
    await s.run('publish');
    expect(s.conflict).toBe(true);
    expect(s.draft.title).toBe('Mine');
    expect(send).toHaveBeenCalledTimes(2);
  });
  it('keeps an uncertain creation after a bare conflict and absent receipt', async () => {
    const send = vi
      .fn()
      .mockRejectedValueOnce({ status: 409 })
      .mockResolvedValueOnce({ state: 'unknown' });
    const session = new LearningSession(1, registered(send), () => {});
    session.edit({ ...empty(), title: 'Pending' });
    await session.run('save');
    expect(session.pending).toEqual(send.mock.calls[0][1]);
    expect(session.canAutosave).toBe(false);
    expect(session.protected).toBe(true);
  });
});
