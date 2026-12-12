import { useState, type RefObject } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import quickRulesMarkdown from '../../reglas-rapidas.md?raw';
import fullRulesMarkdown from '../../reglas-burako.md?raw';

type RulesDialogProps = {
  dialogRef: RefObject<HTMLDialogElement>;
};

export function RulesDialog({ dialogRef }: RulesDialogProps) {
  const [selectedRules, setSelectedRules] = useState<'quick' | 'full'>('quick');
  const rulesMarkdown = selectedRules === 'quick' ? quickRulesMarkdown : fullRulesMarkdown;

  return (
    <dialog
      ref={dialogRef}
      className="rules-dialog"
      aria-labelledby="rules-dialog-title"
      onClick={(event) => { if (event.target === event.currentTarget) dialogRef.current?.close(); }}
    >
      <div className="rules-dialog-content">
        <header className="rules-dialog-header">
          <h2 id="rules-dialog-title">Reglas del Burako</h2>
          <button className="discard-dialog-close" type="button" aria-label="Cerrar reglas" autoFocus onClick={() => dialogRef.current?.close()}>×</button>
        </header>
        <div className="rules-dialog-scroll">
          <div className="rules-dialog-switch" role="group" aria-label="Versión de las reglas">
            <button
              className={`rules-dialog-option${selectedRules === 'quick' ? ' active' : ''}`}
              type="button"
              aria-pressed={selectedRules === 'quick'}
              onClick={() => setSelectedRules('quick')}
            >
              Versión rápida
            </button>
            <button
              className={`rules-dialog-option${selectedRules === 'full' ? ' active' : ''}`}
              type="button"
              aria-pressed={selectedRules === 'full'}
              onClick={() => setSelectedRules('full')}
            >
              Versión completa
            </button>
          </div>
          <article className="rules-markdown">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{rulesMarkdown}</ReactMarkdown>
          </article>
        </div>
      </div>
    </dialog>
  );
}
