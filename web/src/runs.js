// The user's actions that run Solstice (AUD-19): geometry preview,
// simulation, rendering. An action is one or several invocations; it works
// on the project as it was when it started (AUD-16), and holds its own
// command lines, located errors and cancellation. There is one action at a
// time (AUD-17). No DOM: main.js gives `runSolstice` (runner.js) and shows
// what the hooks tell.
import { parseSolsticeErrors } from './parsers.js';
import { createProgress, planInvocations } from './progress.js';

/**
 * The files and roles of a project, for one action. The bytes are shared,
 * not copied: an edit replaces those of a file, it never writes into them
 * (project.js).
 */
export function snapshot({ files, scene, receivers, modified }) {
  return Object.freeze({
    files: Object.freeze(Object.assign(Object.create(null), files)),
    scene,
    receivers,
    modified: Object.freeze(Object.assign(Object.create(null), modified)),
  });
}

// The memory of the build goes up to 4 GB (wasm/build.sh). It never shrinks: a
// run that failed for lack of memory ends within a growth step of that limit.
const MEMORY_FULL = 3.5 * 2 ** 30;

/** The first reason in the standard error of a failed run, '' without one. */
function reason(stderr) {
  const line = stderr.map((l) => l.trim()).find((l) => l && !/^warning\b/i.test(l)) ?? '';
  // "error: …", "./this.program: …" (options): not for the user.
  return line.replace(/^(error|\S*this\.program):\s*/i, '');
}

/**
 * What to say of a run that failed without an error located in a file:
 * Solstice's own reason, and the memory when it was full, which Solstice
 * does not say ("Error in integrating the solar flux.").
 */
export function failureMessage({ code, memory }, stderr) {
  const why = reason(stderr);
  const message = why
    ? `Solstice failed: ${why}`
    : `Solstice failed (exit code ${code}), see the log.`;
  if (!(memory >= MEMORY_FULL)) return message;
  return `${message} The run had filled the 4 GB of memory it can use: try fewer Threads first, then fewer Realisations.`;
}

const cancelled = () => Object.assign(new Error('Cancelled'), { cancelled: true });

/**
 * One action at a time over `runSolstice`. Hooks, all optional, called for
 * the current action only, never for one that was replaced:
 * - busy(boolean): an action that the user can stop started or ended;
 * - command(args): an invocation starts;
 * - status(text): what is being computed;
 * - line(stream, text): a line Solstice printed;
 * - exit(result): an invocation ended ({ code, elapsed, memory });
 * - errors(list, project): errors located in files of the project so far;
 * - progress(state | null): sun positions done, null when over;
 * - failed(error): the action failed, or was stopped (`error.cancelled`);
 *   `error.solstice`: while Solstice ran, the log tells more.
 */
export function createRuns(runSolstice, hooks = {}, { interval = 500 } = {}) {
  let active = null;

  function createAction(project, stoppable) {
    let invocation = null;
    let stopped = false;
    const commands = [];
    const located = [];
    const tell = (hook, ...args) => {
      if (active === action) hooks[hook]?.(...args);
    };

    /** Run Solstice once; its output files are in the result's `files`. */
    async function solstice(label, args, outputs) {
      if (stopped) throw cancelled();
      if (!project.scene || !project.files[project.scene]) {
        throw new Error('No scene file selected.');
      }
      commands.push([...args]);
      tell('command', args);
      tell('status', `${label}…`);
      const stderr = [];
      invocation = runSolstice({
        files: project.files,
        args,
        outputs,
        onLine: (stream, line) => {
          if (stream === 'stderr') stderr.push(line);
          tell('line', stream, line);
        },
      });
      let result;
      try {
        result = await invocation.promise;
      } catch (error) {
        error.solstice = true;
        throw error;
      } finally {
        invocation = null;
      }
      // Stopped as it ended: its result is not used.
      if (stopped) throw cancelled();
      tell('exit', result);
      // Those of every invocation of the action (geometry, simulation…).
      const errors = parseSolsticeErrors(stderr.join('\n')).filter((e) =>
        Object.hasOwn(project.files, e.file),
      );
      located.push(...errors);
      tell('errors', located, { project, first: result.code ? (errors[0] ?? null) : null });
      if (result.code !== 0) {
        const [e] = errors;
        const message = e
          ? `${e.file}:${e.line}:${e.column}: ${e.message}`
          : failureMessage(result, stderr);
        throw Object.assign(new Error(message), { solstice: true });
      }
      return result;
    }

    /**
     * Run Solstice for every sun position of `sunArgs` (simulation,
     * rendering), telling the positions done, the elapsed time and the time
     * left. Solstice prints nothing within one computation, so the positions
     * are split into invocations of consecutive positions sized from the
     * measured time per position (planInvocations: the first alone, then
     * about 2 s each, MAX_INVOCATIONS at most), `makeArgs(groupArgs)` writing
     * `output` with -o; their outputs, concatenated, are byte for byte those
     * of a single invocation with every position (one random generator per
     * position in Solstice). With `joint`, a single invocation (-G: the
     * random state goes from one position to the next). Returns the
     * concatenated output text.
     */
    async function perSun(label, sunArgs, makeArgs, output, { joint = false } = {}) {
      const plan = planInvocations(sunArgs, { joint });
      const { total } = plan;
      const progress = createProgress(total, performance.now());
      const tellProgress = () => tell('progress', progress.state(performance.now()));
      tellProgress();
      const timer = setInterval(tellProgress, interval);
      try {
        let text = '';
        for (let run = plan.next(); run; run = plan.next()) {
          const last = run.first + run.count;
          const step =
            total === 1
              ? ''
              : run.count === 1
                ? ` (sun position ${last} of ${total})`
                : ` (sun positions ${run.first + 1}–${last} of ${total})`;
          const started = performance.now();
          const result = await solstice(`${label}${step}`, makeArgs(run.args), [output]);
          text += result.files[output] ?? '';
          // The worker's run time, or the whole invocation without it
          // (start-up included: smaller groups, the progress kept).
          plan.record(run.count, result.timings?.run ?? performance.now() - started);
          progress.done(performance.now(), run.count);
          tellProgress();
        }
        return text;
      } finally {
        clearInterval(timer);
        tell('progress', null);
      }
    }

    const action = {
      project,
      commands,
      stoppable,
      solstice,
      perSun,
      cancel() {
        stopped = true;
        invocation?.cancel();
      },
    };
    return action;
  }

  /** Cancel the action in progress and forget it: it tells nothing more. */
  function abandon() {
    const action = active;
    if (!action) return false;
    hooks.progress?.(null);
    active = null;
    action.cancel();
    if (action.stoppable) hooks.busy?.(false);
    return action.stoppable;
  }

  return {
    /**
     * Run `body(action)` on a snapshot of `project`, in place of the action
     * in progress, if any. `body` reads the inputs and calls
     * `action.solstice()` and `action.perSun()`, which throw once the action
     * is stopped or replaced; what it throws goes to `failed`.
     */
    async start(project, body, { stoppable = true } = {}) {
      abandon();
      const action = createAction(snapshot(project), stoppable);
      active = action;
      if (stoppable) hooks.busy?.(true);
      try {
        await body(action);
      } catch (error) {
        if (active === action) hooks.failed?.(error);
      } finally {
        if (active === action) {
          active = null;
          if (stoppable) hooks.busy?.(false);
        }
      }
    },
    /** Stop the action in progress, which fails as cancelled. */
    stop: () => active?.cancel(),
    /**
     * The project is replaced: end the action in progress. Returns whether
     * it was one that the user could stop (not a preview).
     */
    abandon,
  };
}
