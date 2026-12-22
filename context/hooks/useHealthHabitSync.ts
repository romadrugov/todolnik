import { useEffect, useRef } from 'react';
import type { Habit } from '../../types';
import { healthConnect, metricAllowed } from '../../utils/healthConnect';
import { getToday, toLocalISOString } from '../../utils/dateUtils';
import type { PendingHabitCompletion } from '../../utils/habitProgress';

type UpdateHealth = (habitId: string, metric: 'steps' | 'distance', totals: Record<string, number>) => Promise<void>;

/** Android is the only writer to Health Connect. The web only saves explicit
 * water intents and displays the last synchronized aggregate. */
export function useHealthHabitSync(userId: string | undefined, habits: Habit[],
  pending: ReadonlyMap<string, PendingHabitCompletion>, updateHealth: UpdateHealth) {
  const latest = useRef({ userId, habits, updateHealth });
  latest.current = { userId, habits, updateHealth };
  const running = useRef(false);
  const lastRead = useRef(0);
  const waterAck = useRef(new Map<string, number>());

  useEffect(() => {
    if (!userId || (!healthConnect.readDaily && !healthConnect.writeWater)) return;
    let canceled = false;
    lastRead.current = 0;
    const ackKey = 'todolnik-hc-water-ack:' + userId;
    try { waterAck.current = new Map(JSON.parse(localStorage.getItem(ackKey) || '[]')); }
    catch { waterAck.current = new Map(); }
    const valid = () => !canceled && latest.current.userId === userId;
    const run = async () => {
      if (!valid() || document.visibilityState === 'hidden' || running.current || !latest.current.habits.some(h => h.healthConnect)) return;
      running.current = true;
      try {
        const status = await healthConnect.getStatus();
        if (status.availability !== 'available' || !valid()) return;
        const linked = latest.current.habits.filter(h => h.userId === userId && h.healthConnect);
        if (healthConnect.writeWater && status.waterAllowed) {
          for (const h of linked.filter(h => h.healthConnect?.metric === 'water')) {
            // Only export durable server state (not a transient optimistic mark).
            if (pending.has(h.id)) continue;
            for (const e of h.healthWaterEvents ?? []) {
              if (!valid()) return;
              if (e.date < h.healthConnect!.sinceDate) continue;
              const current = latest.current.habits.find(x => x.id === h.id);
              const event = current?.healthWaterEvents?.find(x => x.id === e.id);
              if (!event || current?.healthConnect?.metric !== 'water' || pending.has(h.id) || event.revision !== e.revision) continue;
              if ((waterAck.current.get(e.id) ?? 0) >= e.revision) continue;
              try {
                await healthConnect.writeWater(event);
                if (!valid()) return;
                waterAck.current.set(e.id, e.revision);
                try { localStorage.setItem(ackKey, JSON.stringify([...waterAck.current])); } catch {}
              } catch { /* retry on next foreground pass, no health values in logs */ }
            }
          }
        }
        if (!healthConnect.readDaily || Date.now() - lastRead.current < 20000) return;
        lastRead.current = Date.now();
        const today = getToday();
        const dates = Array.from({ length: 7 }, (_, i) => {
          const d = new Date(); d.setDate(d.getDate() - i); return toLocalISOString(d);
        });
        for (const metric of ['steps', 'distance'] as const) {
          if (!valid() || !metricAllowed(status, metric)) continue;
          const selected = linked.filter(h => h.healthConnect?.metric === metric);
          if (!selected.length) continue;
          const totals: Record<string, number> = {};
          for (const date of dates) {
            if (!valid() || date > today || !selected.some(h => date >= h.startDate && date >= h.healthConnect!.sinceDate)) continue;
            try {
              const { value } = await healthConnect.readDaily({ metric, date });
              if (value != null && Number.isFinite(value) && value >= 0) totals[date] = metric === 'distance' ? Math.round(value / 10) / 100 : value;
            } catch { /* missing or revoked data must never reset a habit */ }
          }
          for (const h of selected) {
            if (!valid()) return;
            try { await latest.current.updateHealth(h.id, metric, totals); } catch { /* queued writes retry normally */ }
          }
        }
      } catch { /* Health Connect unavailable; regular habits continue working */ }
      finally { running.current = false; }
    };
    const resume = healthConnect.subscribeToResume?.(() => { lastRead.current = 0; void run(); });
    const timer = window.setInterval(() => void run(), 3000);
    const refresh = () => { if (document.visibilityState === 'visible') { lastRead.current = 0; void run(); } };
    document.addEventListener('visibilitychange', refresh);
    void run();
    return () => { canceled = true; clearInterval(timer); resume?.(); document.removeEventListener('visibilitychange', refresh); };
  }, [userId, pending]);
}
