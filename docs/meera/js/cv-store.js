// Loads this candidate's cv.json once. No DOM: the page, site-actions.js and the bridge
// frame (which has no page) all use it.
import { validateCv } from "../lib/matcher.js";

/**
 * The candidate's résumé data, read from cv.json next to index.html.
 */
export class CvStore {
  /** Where cv.json lives, resolved from this module so any page location works. */
  static URL = new URL("../cv.json", import.meta.url).href;

  static #pending = null;

  /**
   * Read and check cv.json. Later calls get the same promise.
   *
   * :return: A promise of the parsed CV.
   * :raises Error: When cv.json cannot be read or fails its checks.
   */
  static load() {
    if (!CvStore.#pending) {
      CvStore.#pending = CvStore.#read();
    }
    return CvStore.#pending;
  }

  static async #read() {
    const response = await fetch(CvStore.URL, { cache: "no-cache" });
    if (!response.ok) {
      throw new Error(`cv.json answered ${response.status}.`);
    }
    const cv = await response.json();
    const problems = validateCv(cv);
    if (problems.length) {
      throw new Error(`cv.json has problems: ${problems.join(" ")}`);
    }
    return cv;
  }
}
