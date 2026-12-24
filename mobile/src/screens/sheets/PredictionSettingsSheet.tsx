import { useState } from 'react';
import { SheetInput } from '../../components/sheets/SheetField';
import { SheetLayout } from '../../components/sheets/SheetLayout';
import { parseNumber } from '../../components/sheets/numberInput';
import { useConfigStore } from '../../store/configStore';
import { useConnectionStore } from '../../store/connectionStore';
import { emitAprsPredictionOverrideUpdate } from '../../api/socket';
import { NOT_CONNECTED } from './messages';

type Props = {
  callsign: string;
  onDone: () => void;
};

export function PredictionSettingsSheet({ callsign, onDone }: Props) {
  const config = useConfigStore((s) => s.config);
  const connected = useConnectionStore((s) => s.status === 'connected');
  const override = config?.aprs_prediction_overrides?.[callsign];

  const [burstAltitude, setBurstAltitude] = useState(String(override?.pred_burst ?? config?.pred_burst ?? ''));
  const [descentRate, setDescentRate] = useState(String(override?.pred_desc_rate ?? config?.pred_desc_rate ?? ''));
  const [submitted, setSubmitted] = useState(false);

  const pred_burst = parseNumber(burstAltitude, 1, 60000);
  const pred_desc_rate = parseNumber(descentRate, 0.1, 100);

  const handleSave = () => {
    setSubmitted(true);
    if (!connected || pred_burst === null || pred_desc_rate === null) return;
    emitAprsPredictionOverrideUpdate({ callsign, pred_burst, pred_desc_rate });
    onDone();
  };

  return (
    <SheetLayout
      title="Prediction settings"
      subtitle={`For ${callsign} only`}
      error={submitted && !connected ? NOT_CONNECTED : null}
      action={{ label: 'Save override', onPress: handleSave }}
    >
      <SheetInput
        label="Burst altitude (m)"
        value={burstAltitude}
        onChangeText={setBurstAltitude}
        keyboardType="decimal-pad"
        error={submitted && pred_burst === null ? 'Enter an altitude from 1 to 60000 m' : null}
      />
      <SheetInput
        label="Descent rate (m/s)"
        value={descentRate}
        onChangeText={setDescentRate}
        keyboardType="decimal-pad"
        error={submitted && pred_desc_rate === null ? 'Enter a rate from 0.1 to 100 m/s' : null}
      />
    </SheetLayout>
  );
}
