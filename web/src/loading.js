// The waiting wheel (#106), as in solstice-gui: seen when loading takes more
// than 1 second. Reading a large scene blocks the page, so no script could
// show or turn the wheel then: its delay and its turning are CSS animations of
// opacity and transform, which browsers run apart from the page's code.

/** At most this long for an image: a page in the background draws none. */
const IMAGE_MS = 500;

/** Resolves once the browser has shown the current state of the page. */
function painted() {
  if (typeof requestAnimationFrame !== 'function' || document.hidden) return Promise.resolve();
  return new Promise((resolve) => {
    const late = setTimeout(resolve, IMAGE_MS);
    requestAnimationFrame(() => {
      clearTimeout(late);
      setTimeout(resolve); // after the image itself
    });
  });
}

/**
 * `whileLoading(work)`: runs `work`, with `box` (the wheel) on the page until
 * it ends and the 3D view has drawn what it loaded; returns its result. The
 * wheel is there before the page blocks as long as `work` first waits for a
 * file or a worker.
 */
export function createLoading(box) {
  let count = 0;
  const add = (n) => {
    count += n;
    box.hidden = count === 0;
  };
  return async function whileLoading(work) {
    add(1);
    try {
      return await work();
    } finally {
      // The view draws in the image that follows the change, or the next one.
      void painted()
        .then(painted)
        .then(() => add(-1));
    }
  };
}
