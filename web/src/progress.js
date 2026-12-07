// Progress of a Solstice run, from what the CLI writes: Solstice runs one
// computation per sun direction (-D) or time (-T) and writes a "#--- Sun"
// block header to its output when it starts one (solstice(1)). It prints
// nothing within a computation, so the progress is per block: blocks done
// out of the total, the elapsed time and, after the first block, the time
// left. Pure, no DOM.

/** Number of computations (blocks) of a command line: one per -D or -T, at least one. */
export function sunBlockCount(args) {
  return Math.max(1, args.filter((a) => /^-[DT]/.test(a)).length);
}

/** "0:07", "12:05", "1:02:03". */
export function formatDuration(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  const [h, m, sec] = [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60];
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

/** Progress of one invocation with `total` blocks, started at `now` (ms). */
export function createProgress(total, now) {
  const headers = []; // times of the block headers seen
  return {
    total,
    /** A "#--- Sun" header arrived: the previous block is done. */
    block(at) {
      headers.push(at);
    },
    /** { done, total, fraction, elapsed, left } at time `at`; left is null when unknown. */
    state(at) {
      const done = Math.min(Math.max(headers.length - 1, 0), total);
      const elapsed = at - now;
      let left = null;
      if (done > 0 && done < total) {
        // Average time per block, from the first header (start-up left out),
        // minus the time already spent on the current block.
        const perBlock = (headers[done] - headers[0]) / done;
        left = Math.max(0, perBlock * (total - done) - (at - headers[done]));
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
