/**
 * Flying many flights at once, on the phone's or computer's other processor cores (web workers).
 */
/**
 * How many flights to fly at once: all the cores but one, which is left for the screen, and at most six (phones have
 * fast and slow cores, and more than that mostly adds heat).
 * @returns {number}
 */
const poolSize = () => Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 3) - 1));
/**
 * Fly a list of flights on the other cores. Each core takes the next flight as it finishes one, so a slow core holds
 * nothing up. Nothing is flown here if the browser has no workers or one fails: the caller flies what's missing itself.
 * @param {{D:object, L:object}[]} jobs the flights: design and launch conditions
 * @param {{m:object, mb:object|null, mb1:object|null, extra:object[]}} motors the stages' motors, and any others the
 *   design names (in outboard or pod mounts)
 * @param {(i:number, st:object)=>void} got called with each flight's number and summary as it lands, in any order
 * @param {()=>boolean} stop asked often: true stops the run at once
 * @returns {Promise<number>} how many cores flew (0: none could)
 */
export function flyAll(jobs, motors, got, stop) {
  return new Promise((resolve) => {
    const src = document.getElementById("flightworker"),
      crew = [];
    let next = 0,
      left = jobs.length,
      ready = 0,
      url = "",
      watch = 0,
      over = false;
    const end = (n) => {
      if (over) return;
      over = true;
      clearInterval(watch);
      crew.forEach((w) => w.terminate());
      if (url) URL.revokeObjectURL(url);
      resolve(n);
    };
    if (typeof Worker === "undefined" || !src) return end(0);
    const give = (w) => {
      if (next < jobs.length) w.postMessage({ i: next, job: jobs[next++] });
    };
    try {
      url = URL.createObjectURL(new Blob([src.textContent], { type: "text/javascript" }));
      for (let k = Math.min(poolSize(), jobs.length); k > 0; k--) {
        const w = new Worker(url);
        crew.push(w);
        w.onerror = (e) => {
          if (e.preventDefault) e.preventDefault();
          end(0);
        };
        w.onmessageerror = () => end(0);
        w.onmessage = (e) => {
          if (over) return;
          try {
            if (e.data.ready) {
              ready++;
              w.postMessage({ motors });
            } else {
              got(e.data.i, e.data.st);
              if (!--left) return end(crew.length);
            }
            give(w);
          } catch {
            end(0); // something in the design can't be copied to another core
          }
        };
      }
    } catch {
      return end(0);
    }
    const t0 = performance.now();
    watch = setInterval(() => {
      if (stop()) end(crew.length);
      else if (!ready && performance.now() - t0 > 8000) end(0); // none has started
    }, 100);
  });
}
