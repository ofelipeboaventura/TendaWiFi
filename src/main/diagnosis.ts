import { incidents, type Incident, type Diagnosis } from '../shared/diagnosis';
import type { MonitoringState } from '../shared/monitoring';
const weights = [30, 20, 20, 15, 10, 5],
  labels = ['Internet', 'Latência', 'Perda', 'Mesh', 'DNS', 'Recursos'];
type Row = { at: number; duration: number; values: (boolean | null)[] };
export class Observer {
  private rows: Row[] = [];
  private last = 0;
  private uptime = 0;
  private keys = new Map<number, number>();
  private windows = incidents.map(() => ({ start: 0, bad: 0, good: 0, last: 0 }));
  private open = new Map<number, Incident>();
  private fresh = 0;
  private cached: Pick<Diagnosis, 'score' | 'coverage' | 'missing'> = {
    score: null,
    coverage: 0,
    missing: labels,
  };
  observe(s: MonitoringState, at: number) {
    const done: Incident[] = [];
    const check = (i: number, bad: boolean | null, key: number) => {
      if (this.keys.get(i) === key) return;
      this.keys.set(i, key);
      const w = this.windows[i],
        active = this.open.get(i);
      if (bad === null) {
        w.bad = w.good = 0;
        return;
      }
      if (bad) {
        if (!w.bad) w.start = key;
        w.good = 0;
        w.bad++;
        w.last = key;
        if (active) active.end = key;
        else if (w.bad >= 3)
          this.open.set(i, { kind: incidents[i], start: w.start, end: key, resolved: false });
      } else {
        w.bad = 0;
        w.good++;
        if (active && w.good === 1) active.end = key;
        if (active && w.good >= 2) {
          done.push({ ...active, resolved: true });
          this.open.delete(i);
        }
      }
    };
    if (s.status === 'offline') {
      check(1, true, at);
      return done;
    }
    const t = s.sampledAt;
    if (!t || t === this.last || s.status !== 'collecting' || !s.overview) return done;
    const gap = t - this.last,
      broken =
        gap > Math.max(3500, s.settings.pollIntervalMs * 1.5) || gap <= 0 || !!s.chart?.point?.breakBefore;
    if (broken && this.last) {
      if (t > this.last && !this.open.has(1))
        done.push({ kind: incidents[5], start: this.last, end: t, resolved: true });
      for (const [i, value] of this.open)
        if (i !== 1) {
          done.push(value);
          this.open.delete(i);
        }
      this.windows.forEach((w, i) => {
        if (i !== 1) w.bad = w.good = 0;
      });
      this.rows = [];
    }
    if (this.last && s.overview.uptime + 2 < this.uptime)
      done.push({ kind: incidents[6], start: t, end: t, resolved: true });
    this.uptime = s.overview.uptime;
    this.last = t;
    const ext = s.quality.slice(1).filter((q) => q.lastAt && t - q.lastAt < 12500);
    const ok = ext.filter((q) => q.lastLatency != null);
    const latency = ok.length ? ok.some((q) => q.lastLatency! <= s.settings.latencyMs) : null;
    const loss = ext.some((q) => q.loss != null)
      ? ext.some((q) => q.loss != null && q.loss < s.settings.lossPercent)
      : null;
    const dns = (s.extraQuality ?? []).filter(
      (q) => q.kind === 'dns' && t - q.at <= 65000 && q.status !== 'error',
    );
    const r = s.resources.find(
      (r) => r.current && r.sampledAt && t - r.sampledAt <= 360000 && r.cpu != null && r.memory != null,
    );
    const mesh = s.nodes.length ? s.nodes.every((n) => n.online) : null;
    const dnsOk = dns.length ? dns.some((p) => p.status === 'success') : null;
    const values = [
      s.overview.internet,
      latency,
      loss,
      mesh,
      dnsOk,
      r ? r.cpu! < s.settings.cpuPercent && r.memory! < s.settings.memoryPercent : null,
    ];
    this.rows.push({ at: t, duration: broken ? 0 : gap, values });
    this.rows = this.rows.filter((x) => x.at > t - 900000);
    check(0, !s.overview.internet, t);
    check(1, false, t);
    if (s.chart?.topologyUpdated) check(2, mesh === null ? null : !mesh, t);
    if (dns.length) check(3, !dnsOk, Math.max(...dns.map((x) => x.at)));
    if (ext.length) check(4, latency === false || loss === false, Math.max(...ext.map((x) => x.lastAt!)));
    if (broken || t - this.fresh >= 10000) {
      this.fresh = t;
      const coverage = Math.min(100, this.rows.reduce((n, x) => n + x.duration, 0) / 9000);
      let weight = 0,
        total = 0;
      const missing: string[] = [];
      weights.forEach((w, i) => {
        let duration = 0,
          good = 0;
        for (const row of this.rows)
          if (row.values[i] != null) {
            duration += row.duration;
            if (row.values[i]) good += row.duration;
          }
        if (duration < 720000) {
          missing.push(labels[i]);
          return;
        }
        weight += w;
        total += (w * good) / duration;
      });
      this.cached = {
        score: weight >= 70 && coverage >= 80 ? Math.round((100 * total) / weight) : null,
        missing,
        coverage,
      };
    }
    return done;
  }
  report(events: Incident[], now: number): Diagnosis {
    const active = [...this.open.values()];
    const cap =
      this.rows.at(-1)?.values[0] === false ||
      active.some((i) => i.kind === incidents[0] || i.kind === incidents[1])
        ? 39
        : this.rows.at(-1)?.values[3] === false
          ? 89
          : 100;
    return {
      ...this.cached,
      score:
        !this.last || now - this.last > 8000 || this.cached.score === null
          ? null
          : Math.min(cap, this.cached.score),
      events,
      open: active,
      at: this.last,
    };
  }
}
