import { Button } from '../../ui';

interface SerialTabProps {
  serialLogs: string[];
  onClearSerial: () => void;
}

export function SerialTab({ serialLogs, onClearSerial }: SerialTabProps) {
  return (
    <div className="flex flex-col flex-1 min-h-[180px]">
      <div className="flex justify-between items-center mb-1.5">
        <span className="text-xs font-semibold text-text-muted">Serial Monitor</span>
        <Button size="xs" variant="ghost" onClick={onClearSerial}>
          Limpar
        </Button>
      </div>
      <div
        role="log"
        aria-live="polite"
        className="flex-1 p-2 rounded-md bg-surface-deep border border-border-subtle font-mono text-[11px] text-green-400 overflow-y-auto whitespace-pre-wrap"
      >
        {serialLogs.length === 0
          ? 'Nenhuma saída serial ainda. Inicie a simulação para visualizar logs.'
          : serialLogs.slice(-80).join('\n')}
      </div>
    </div>
  );
}
