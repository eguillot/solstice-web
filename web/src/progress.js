// Progress of a run over several sun positions. Solstice prints nothing
// within one computation (solstice(1)), so the app splits the positions into
// a bounded number of invocations of consecutive positions (-D, or -T with
// their -A and -L) and counts the positions done: elapsed time and, after the
// first invocation, the time left. Pure, no DOM.

/** Most invocations of one run: bounds the start-up overhead (≈ 1 s each). */
export const MAX_INVOCATIONS = 32;

/**
 * Split sun arguments into at most `max` invocations of consecutive sun
 * positions, sizes differing by one at most, in order, every position once:
 * [{ args, count }]. -D values form the positions; with -T, each invocation
 * repeats the options before the first -T (-A, -L). Values glued to their
 * flag (-D90,45) are kept as typed. No position: one invocation, as given.
 */
export function sunInvocations(args, max = MAX_INVOCATIONS) {
  const positions = [];
  const prefix = [];
  for (let i = 0; i < args.length; i += 1) {
    const flag = args[i];
    const one = flag.length > 2 ? [flag] : [flag, args[(i += 1)]];
    if (/^-[DT]/.test(flag)) positions.push(one);
    else prefix.push(...one);
  }
  if (!positions.length) return [{ args, count: 1 }];
  const groups = Math.min(positions.length, max);
  const out = [];
  let at = 0;
  for (let g = 0; g < groups; g += 1) {
    const size = Math.floor(positions.length / groups) + (g < positions.length % groups ? 1 : 0);
    const chunk = positions.slice(at, at + size);
    at += size;
    out.push({ args: [...prefix, ...chunk.flat()], count: chunk.length });
  }
  return out;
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
  let done = 0;
  let last = now; // time the last invocation ended
  return {
    total,
    /** `count` sun positions (one invocation) are done. */
    done(at, count = 1) {
      done = Math.min(done + count, total);
      last = at;
    },
    /** { done, total, fraction, elapsed, left } at time `at`; left is null when unknown. */
    state(at) {
      const elapsed = at - now;
      let left = null;
      if (done > 0 && done < total) {
        // Average time per position (start-ups included: each invocation has
        // its own), minus the time already spent on the current invocation.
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
