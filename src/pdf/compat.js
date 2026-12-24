// PDF.js reads the text of a page with "for await" over a stream. Chrome before version 124 has streams
// but cannot be looped over that way, and the PDF reader stopped there with "is not async iterable".
// This adds the missing piece where it is absent and changes nothing in browsers that have it.
(() => {
  'use strict';
  if (typeof ReadableStream === 'undefined' || typeof Symbol === 'undefined' || !Symbol.asyncIterator) return;
  if (typeof ReadableStream.prototype[Symbol.asyncIterator] === 'function') return;
  const values = function () {
    const reader = this.getReader();
    let finished = false;
    return {
      next() {
        if (finished) return Promise.resolve({ done: true, value: undefined });
        return reader.read().then((step) => {
          if (step.done) { finished = true; reader.releaseLock(); return { done: true, value: undefined }; }
          return { done: false, value: step.value };
        }, (err) => { finished = true; reader.releaseLock(); throw err; });
      },
      // Leaving the loop early cancels the stream, as the standard version does.
      return(value) {
        if (finished) return Promise.resolve({ done: true, value });
        finished = true;
        const cancelled = reader.cancel(value);
        reader.releaseLock();
        return cancelled.then(() => ({ done: true, value }));
      },
      [Symbol.asyncIterator]() { return this; }
    };
  };
  Object.defineProperty(ReadableStream.prototype, Symbol.asyncIterator, { value: values, writable: true, configurable: true });
  if (typeof ReadableStream.prototype.values !== 'function') Object.defineProperty(ReadableStream.prototype, 'values', { value: values, writable: true, configurable: true });
})();
