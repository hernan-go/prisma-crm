import { useCallback, useState, type ReactNode } from 'react';
import { KnowledgeDialog } from '../KnowledgeDialog';

type Confirmation = { title: string; detail: ReactNode; action: () => void; sensitive?: boolean };

export function useLearningConfirmation(checking = false) {
  const [request, setRequest] = useState<Confirmation>();
  const close = useCallback(() => setRequest(undefined), []);
  const dialog = request && (
    <KnowledgeDialog title={request.title} close={close} className="learning-confirm">
      <div>{request.detail}</div>
      {checking && <p role="status">Verificando acceso. Esperá para confirmar.</p>}
      <div className="learning-actions">
        <button type="button" data-initial-focus onClick={close}>
          Volver
        </button>
        <button
          type="button"
          disabled={checking}
          className={request.sensitive ? 'danger' : 'primary'}
          onClick={() => {
            close();
            request.action();
          }}
        >
          {request.title}
        </button>
      </div>
    </KnowledgeDialog>
  );
  return { confirm: setRequest, dialog, close };
}
export type LearningExitGuard = (proceed: () => void) => boolean;
