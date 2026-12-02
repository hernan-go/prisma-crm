import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from '../../client/App';
import { dashboardDate } from '../../client/dashboard-model';
import '../../client/styles.css';

const { year, month } = dashboardDate(new Date());
const currentPeriod = { id: 1, year, month, status: 'open' };
const nextPeriod = {
  id: 2,
  year: month === 12 ? year + 1 : year,
  month: month === 12 ? 1 : month + 1,
  status: 'open',
};
let periods = [currentPeriod];
let releaseCatalog: (() => void) | undefined;
let previewRequests = 0;
let previewPeriod: FormDataEntryValue | null = null;

const json = (body: unknown, status = 200) => Response.json(body, { status });
function report(id: string, value: string) {
  document.getElementById(id)!.textContent = value;
}

window.fetch = async (input, init) => {
  const path = new URL(String(input), location.origin).pathname;
  if (path === '/api/periods' && init?.method === 'POST') {
    const command = JSON.parse(String(init.body));
    if (command.year !== nextPeriod.year || command.month !== nextPeriod.month)
      return json({ message: 'El fixture espera el próximo mes.' }, 422);
    periods = [nextPeriod, currentPeriod];
    releaseCatalog = () => {};
    report('catalog-state', 'Alta respondida');
    return json({ id: nextPeriod.id }, 201);
  }
  if (path === '/api/periods') {
    if (releaseCatalog) {
      await new Promise<void>((resolve) => {
        releaseCatalog = resolve;
        report('catalog-state', 'Actualización del catálogo pendiente');
      });
    }
    return json(periods);
  }
  if (path === '/api/forms-import/preview' && init?.body instanceof FormData) {
    previewRequests += 1;
    const period = init.body.get('period_id');
    previewPeriod = period;
    report('preview-state', `${previewRequests} solicitud(es), último período ${period}`);
    if (period !== '2') return json({ message: 'Período inesperado en la vista previa.' }, 422);
    return json({ headers: ['Nombre'], mapping: {}, rows: [], schedules: [] });
  }
  if (path === '/api/enrollments') return json([]);
  return json({ message: 'Solicitud fuera del fixture.' }, 404);
};

const client = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
});
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={client}>
    <section aria-label="Controles del fixture">
      <button
        onClick={() => {
          const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('main button'));
          const read = buttons.find((button) => button.textContent === 'Leer respuestas');
          const remap = buttons.find(
            (button) => button.textContent === 'Aplicar mapeo y reiniciar revisión',
          );
          const selectors = Array.from(
            document.querySelectorAll<HTMLSelectElement>('select[aria-label="Período activo"]'),
          );
          const passed =
            selectors.length > 0 &&
            selectors.every(({ value }) => value === '0') &&
            read?.disabled === true &&
            remap?.disabled === true &&
            previewRequests === 1 &&
            previewPeriod === '2';
          report(
            'forms-regression',
            passed ? 'Forms: regresión aprobada' : 'Forms: regresión fallida',
          );
        }}
      >
        Comprobar pérdida de selección
      </button>
      <button
        onClick={() => {
          const release = releaseCatalog;
          releaseCatalog = undefined;
          release?.();
          report('catalog-state', 'Actualización del catálogo liberada');
        }}
      >
        Liberar catálogo
      </button>
      <button
        onClick={() => {
          periods = [currentPeriod];
          void client.invalidateQueries({ queryKey: ['periods'] });
        }}
      >
        Retirar período futuro del catálogo
      </button>
      <button
        onClick={() => {
          const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
          const transfer = new DataTransfer();
          transfer.items.add(new File(['Nombre\nPersona sintética\n'], 'synthetic.csv'));
          input.files = transfer.files;
          input.dispatchEvent(new Event('change', { bubbles: true }));
        }}
      >
        Adjuntar CSV sintético
      </button>
      <output id="catalog-state">Catálogo inicial</output>
      <output id="preview-state">0 solicitudes de vista previa</output>
      <output id="forms-regression" />
    </section>
    <MemoryRouter initialEntries={['/importar-forms']}>
      <App />
    </MemoryRouter>
  </QueryClientProvider>,
);
