// unref() so this pending timer never keeps the process (or a test runner)
// alive on its own.
function scheduleDelete(deleteFn, ms) {
  setTimeout(() => {
    deleteFn().catch(() => {});
  }, ms).unref();
}

module.exports = { scheduleDelete };
