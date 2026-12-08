// Progress of a run over several sun positions. Solstice prints nothing
// within one computation (solstice(1)), so the app splits the positions into
// invocations of consecutive positions (-D, or -T with their -A and -L) and
// counts the positions done: elapsed time and, after the first invocation,
// the time left. Each invocation costs about 0.2 s (worker, module and
// thread pool start, scene read: audit 2026-12-07, AUD-02), so the groups
// are sized from the measured time per position: the first position runs
// alone, the next groups last about TARGET_INVOCATION_MS each, and there are
// MAX_INVOCATIONS at most. Pure, no DOM.

/** Most invocations of one run: bounds the start-up overhead. */
export const MAX_INVOCATIONS = 32;

/** Wanted duration of one invocation after the first (ms): ≥ 10× its start-up. */
export const TARGET_INVOCATION_MS = 2000;

/**
 * Sun arguments split into the options common to every position (-A, -L…)
 * and the positions (-D, -T and their value). Values glued to their flag
 * (-D90,45) are kept as typed.
 */
export function splitSunArgs(args) {
  const positions = [];
  const prefix = [];
  for (let i = 0; i < args.length; i += 1) {
    const flag = args[i];
    const one = flag.length > 2 ? [flag] : [flag, args[(i += 1)]];
    if (/^-[DT]/.test(flag)) positions.push(one);
    else prefix.push(...one);
  }
  return { prefix, positions };
}

/**
 * Plan of the invocations of a run, sized as it goes. next() gives the next
 * invocation, `{ args, count, first }` (first: index of its first position),
 * or null when every position is given; record(count, ms) gives the run time
 * of an invocation of `count` positions (main() to exit, start-up excluded,
 * scene read included) before the next one is asked for. Without it, the
 * rest of the positions go in one invocation. Positions keep their order and each is
 * given once. No position: one invocation, as given. `joint`: one invocation
 * of every position (-G: the random state goes from one to the next).
 */
export function planInvocations(
  args,
  { max = MAX_INVOCATIONS, target = TARGET_INVOCATION_MS, joint = false } = {},
) {
  const { prefix, positions } = splitSunArgs(args);
  const total = Math.max(1, positions.length);
  let given = 0;
  let invocations = 0;
  let perPosition = null; // ms per position, from the invocations recorded
  let previous = null; // { count, ms } of the last invocation recorded
  let fixed = null; // ms of each run that do not depend on its size
  const one = (count) => {
    const chunk = positions.slice(given, given + count);
    const out = { args: [...prefix, ...chunk.flat()], count, first: given };
    given += count;
    invocations += 1;
    return out;
  };
  return {
    total,
    next() {
      if (!positions.length) {
        if (invocations) return null;
        invocations = 1;
        given = 1;
        return { args, count: 1, first: 0 };
      }
      const remaining = positions.length - given;
      if (remaining <= 0) return null;
      if (joint) return one(remaining);
      let size;
      if (invocations === 0) size = 1;
      else if (!perPosition) size = remaining;
      else size = Math.max(1, Math.floor(target / perPosition));
      // At most `max` invocations: the ones left share what remains (the
      // first, alone, is always a probe).
      if (invocations > 0) {
        size = Math.max(size, Math.ceil(remaining / Math.max(1, max - invocations)));
      }
      // No short last group: it would cost a start-up for little.
      if (remaining - size < Math.ceil(size / 4)) size = remaining;
      return one(Math.min(size, remaining));
    },
    record(count, ms) {
      if (!(count > 0 && Number.isFinite(ms) && ms >= 0)) return;
      // The run time holds a fixed part (scene read, about 75 ms), so ms/count
      // overestimates short positions. Two invocations of different sizes
      // give it (the slope is the time per position); it is then removed
      // from the next ones. The estimate is kept within [ms/count / 8,
      // ms/count]: a fixed part is never negative, and noise must not blow a
      // group up.
      const average = ms / count;
      if (previous && previous.count !== count) {
        const slope = (ms - previous.ms) / (count - previous.count);
        if (Number.isFinite(slope) && slope > 0) fixed = Math.max(0, ms - slope * count);
      }
      const estimate = fixed === null ? average : (ms - fixed) / count;
      perPosition = Math.min(average, Math.max(average / 8, estimate));
      previous = { count, ms };
    },
  };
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
