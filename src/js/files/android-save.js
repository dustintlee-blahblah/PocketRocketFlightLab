/**
 * Saving a file in the Android app: the phone's own file picker opens, and the app tells the page how it ended.
 */
let waiter = null;
/**
 * Hands a file to the Android app and waits until it is written, or the person cancels.
 * @param {function(object):void} give called with the app's bridge: gives it the file
 * @returns {Promise<{status:string, uri?:string}>} "saved", with the file's place on the phone
 * @throws {Error} with code "declined" when cancelled, or when the file couldn't be written
 */
export async function androidSave(give) {
  const r = await new Promise((done) => {
    if (waiter) waiter({ status: "cancelled" });
    waiter = done;
    give(window.PocketRocketApp);
  });
  if (r.status === "saved") return r;
  throw Object.assign(new Error("the phone couldn’t write it."), r.status === "cancelled" ? { code: "declined" } : {});
}
/**
 * Start-up: what this module does when the app opens (called once, in order, from main.js).
 */
export function start() {
  // the Android app calls this when its file picker closes
  window.prSaveDone = (status, uri) => {
    const w = waiter;
    waiter = null;
    if (w) w({ status, uri });
  };
}
