// Progress of a run over several sun positions. Solstice prints nothing
// within one computation (solstice(1)), so the app runs one invocation per
// sun position (-D, or -T with its -A and -L) and counts the invocations
// done: elapsed time and, after the first one, the time left. Pure, no DOM.

/**
 * One argument list per sun position: ["-D", d] pairs, or each "-T" time with
 * the options before the first "-T" (-A, -L). Values glued to their flag
 * (-D90,45) are kept as typed.
 */
export function perSunArgs(args) {
  const runs = [];
  const prefix = [];
  for (let i = 0; i < args.length; i += 1) {
    const flag = args[i];
    const glued = flag.length > 2;
    const one = glued ? [flag] : [flag, args[i + 1]];
    if (!glued) i += 1;
    if (/^-D/.test(flag)) runs.push(one);
    else if (/^-T/.test(flag)) runs.push([...prefix, ...one]);
    else prefix.push(...one);
  }
  return runs.length ? runs : [args];
}

/** "0:07", "12:05", "1:02:03". */
export function formatDuration(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  const [h, m, sec] = [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60];
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

/** Progress of `total` sun positions, started at `now` (ms). */
export function createProgress(total, now) {
  const ends = []; // times the sun positions were done
  return {
    total,
    /** A sun position is done. */
    done(at) {
      ends.push(at);
    },
    /** { done, total, fraction, elapsed, left } at time `at`; left is null when unknown. */
    state(at) {
      const done = Math.min(ends.length, total);
      const elapsed = at - now;
      let left = null;
      if (done > 0 && done < total) {
        // Average time per position (start-up included: each invocation has
        // its own), minus the time already spent on the current one.
        const last = ends[done - 1];
        left = Math.max(0, ((last - now) / done) * (total - done) - (at - last));
      }
      return { done, total, fraction: done / total, elapsed, left };
    },
  };
}

/** "2/5 sun positions · 0:12 elapsed · about 0:20 left". */
export function progressLabel({ done, total, elapsed, left }) {
  const parts = [];
  if (total > 1) parts.push(`${done}/${total} sun positions`);
  parts.push(`${formatDuration(elapsed)} elapsed`);
  if (left !== null) parts.push(`about ${formatDuration(left)} left`);
  return parts.join(' · ');
}
