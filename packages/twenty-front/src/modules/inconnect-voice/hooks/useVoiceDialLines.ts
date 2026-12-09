import { getVoiceDialLines } from '@/inconnect-voice/utils/voiceApi';
import { useEffect, useState } from 'react';

export const useVoiceDialLines = (recordId?: string, enabled = true) => {
  const [data, setData] =
    useState<Awaited<ReturnType<typeof getVoiceDialLines>>>();
  const [selected, setSelected] = useState<string>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let timer: number | undefined;
    const refresh = async () => {
      try {
        const result = await getVoiceDialLines(
          AbortSignal.any([controller.signal, AbortSignal.timeout(5_000)]),
          recordId,
        );
        if (controller.signal.aborted) return;
        setData(result);
        setFailed(false);
      } catch {
        if (controller.signal.aborted) return;
        setData(undefined);
        setFailed(true);
      }
      timer = window.setTimeout(() => void refresh(), 15_000);
    };
    void refresh();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [enabled, recordId]);

  const lines = data?.lines ?? [];
  const effectiveLine =
    lines.length === 1 ? lines[0] : lines.find(({ id }) => id === selected);

  return {
    lines,
    selected: effectiveLine?.id,
    select: setSelected,
    canDial: data?.mode === 'legacy' || Boolean(effectiveLine),
    loading: !data && !failed,
    failed,
    mode: data?.mode,
  };
};
