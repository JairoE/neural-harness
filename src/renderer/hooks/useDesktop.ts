import { useCallback, useEffect, useState } from "react";
import type { DashboardSnapshot, DesktopClient } from "../../shared/desktop";

export function useDesktop(client: DesktopClient) {
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setSnapshot(await client.bootstrap());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Skill Manager could not start");
    }
  }, [client]);

  useEffect(() => { void load(); }, [load]);

  async function run(name: string, work: () => Promise<DashboardSnapshot>) {
    if (pending) return;
    setPending(name);
    setError(null);
    try {
      setSnapshot(await work());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "That action could not be completed");
    } finally {
      setPending(null);
    }
  }

  return { snapshot, error, pending, load, run };
}
