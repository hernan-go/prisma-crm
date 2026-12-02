import { Children, isValidElement, type ContextType } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App, { PeriodContext } from '../client/App';
import { PeriodForm } from '../client/Periods';

const harness = vi.hoisted(() => ({
  state: [] as unknown[],
  effects: [] as { run: () => unknown; deps?: readonly unknown[] }[],
  previous: [] as (readonly unknown[] | undefined)[],
  cursor: 0,
  query: {} as Record<string, unknown>,
  location: { pathname: '/', key: 'initial' },
  navigate: () => {},
}));

vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useState: (initial: unknown) => {
    const index = harness.cursor++;
    if (!(index in harness.state)) harness.state[index] = initial;
    return [
      harness.state[index],
      (next: unknown) => {
        harness.state[index] = typeof next === 'function' ? next(harness.state[index]) : next;
      },
    ];
  },
  useEffect: (run: () => unknown, deps?: readonly unknown[]) => {
    harness.effects.push({ run, deps });
  },
}));
vi.mock('react-router-dom', async (original) => ({
  ...(await original<typeof import('react-router-dom')>()),
  useLocation: () => harness.location,
  useNavigate: () => harness.navigate,
}));
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<typeof import('@tanstack/react-query')>()),
  useQuery: () => harness.query,
}));
vi.mock('../client/components', async (original) => ({
  ...(await original<typeof import('../client/components')>()),
  useDisclosure: () => ({ setOpen: () => {} }),
}));

const november = { id: 1, year: 2026, month: 11, status: 'open' };
const december = { id: 2, year: 2026, month: 12, status: 'open' };
const january = { id: 3, year: 2027, month: 1, status: 'open' };

function renderTree() {
  harness.cursor = 0;
  harness.effects = [];
  const app = App();
  harness.effects.forEach(({ run, deps }, index) => {
    const previous = harness.previous[index];
    if (!deps || !previous || deps.some((value, i) => !Object.is(value, previous[i]))) run();
    harness.previous[index] = deps;
  });
  return app;
}

function renderApp(): ContextType<typeof PeriodContext> {
  return renderTree().props.value;
}

function catalog(data: (typeof november)[]) {
  harness.query = {
    data,
    isSuccess: true,
    isFetchedAfterMount: true,
    fetchStatus: 'idle',
    dataUpdatedAt: Number(harness.query.dataUpdatedAt ?? 0) + 1,
  };
  renderApp();
  return renderApp();
}

function remount() {
  harness.state = [];
  harness.previous = [];
}

beforeEach(() => {
  remount();
  harness.location = { pathname: '/', key: 'initial' };
  harness.query = {};
  vi.stubGlobal('window', new EventTarget());
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-26T18:00:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('selects the institutional month even when the API lists a future period first', () => {
  expect(catalog([december, november]).period).toBe(november.id);
});

it('selects a closed current period and keeps it selected when it is reopened', () => {
  expect(catalog([december, { ...november, status: 'closed' }]).period).toBe(november.id);
  expect(catalog([december, november]).period).toBe(november.id);
});

it.each([[december], []])(
  'stays unselected when the current period is absent (%j)',
  (...periods) => {
    expect(catalog(periods).period).toBe(0);
    expect(catalog([december, november]).period).toBe(0);
  },
);

it('ignores initial cached data and read errors until a catalog is confirmed', () => {
  harness.query = { data: [december], isSuccess: true, isFetchedAfterMount: false };
  renderApp();
  expect(renderApp().period).toBe(0);
  harness.query = { ...harness.query, isSuccess: false, isFetchedAfterMount: true };
  renderApp();
  expect(renderApp().period).toBe(0);
  expect(catalog([december, november]).period).toBe(november.id);
});

it('keeps a deliberate historical choice across navigation, midnight and refresh', () => {
  vi.setSystemTime(new Date('2026-12-31T18:00:00Z'));
  catalog([january, december, november]).selectPeriod?.(november.id);
  harness.location = { pathname: '/pagos', key: 'payments' };
  vi.setSystemTime(new Date('2027-01-01T03:00:00Z'));
  expect(catalog([january, december, november]).period).toBe(november.id);
  remount();
  expect(catalog([january, december, november]).period).toBe(january.id);
});

it.each([
  ['2027-01-01T02:59:59Z', december.id],
  ['2027-01-01T03:00:00Z', january.id],
])('uses institutional midnight at %s', (instant, expected) => {
  vi.setSystemTime(new Date(instant));
  expect(catalog([january, december]).period).toBe(expected);
});

it('keeps an explicit future choice until the refreshed catalog includes it', () => {
  catalog([november]).createPeriod?.();
  const form = Children.toArray(renderTree().props.children).find(
    (child) =>
      isValidElement<{ onCreated: (id: number) => void }>(child) && child.type === PeriodForm,
  );
  if (!isValidElement<{ onCreated: (id: number) => void }>(form))
    throw new Error('Missing period form');
  form.props.onCreated(december.id);
  harness.query = { ...harness.query, fetchStatus: 'fetching' };
  expect(renderApp().period).toBe(0);
  harness.query = { ...harness.query, fetchStatus: 'idle', isSuccess: false };
  expect(renderApp().period).toBe(0);
  expect(catalog([december, november]).period).toBe(december.id);
  remount();
  expect(catalog([december, november]).period).toBe(november.id);
});

it('clears a deleted selection only after confirmation and waits for another choice', () => {
  catalog([december, november]).selectPeriod?.(december.id);
  harness.query = { ...harness.query, isSuccess: false };
  expect(renderApp().period).toBe(december.id);
  expect(catalog([november]).period).toBe(0);
  expect(catalog([december, november]).period).toBe(0);
  renderApp().selectPeriod?.(november.id);
  expect(renderApp().period).toBe(november.id);
});
