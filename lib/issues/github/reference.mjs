/**
 * Reading a user's `external_ref` as a GitHub issue reference. A reference is
 * the user's own text and never an ID: this only answers "does it name a
 * specific GitHub issue", so a migration can tell an item that already lives in
 * the target repository from one that merely mentions it.
 *
 * Pure Node.js built-ins only.
 */

const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/;
const REPO = /^[A-Za-z0-9._-]+$/;
const NUMBER = /^[1-9][0-9]{0,9}$/;

const validName = (owner, repo) => OWNER.test(owner) && REPO.test(repo) && repo !== "." && repo !== "..";

/**
 * Parse `value` as a reference to one GitHub issue. Accepted forms, nothing
 * trimmed or case-folded in the value:
 *   `https://github.com/<owner>/<repo>/issues/<n>` (https on host github.com only),
 *   `<owner>/<repo>#<n>`, and `<repo>#<n>` (the owner is `home.owner`).
 *
 * @param {unknown} value
 * @param {{ owner: string, repo: string }} home - the target repository
 * @returns {{ owner: string, repo: string, number: number } | null}
 */
export function parseGithubReference(value, home) {
  if (typeof value !== "string" || value === "") return null;

  if (value.startsWith("https://")) {
    let url;
    try {
      url = new URL(value);
    } catch {
      return null;
    }
    if (url.protocol !== "https:" || url.hostname !== "github.com" || url.username !== "" || url.password !== "" || url.port !== "" || url.search !== "" || url.hash !== "") return null;
    const m = /^\/([^/]+)\/([^/]+)\/issues\/([0-9]+)$/.exec(url.pathname);
    if (!m || !validName(m[1], m[2]) || !NUMBER.test(m[3])) return null;
    return { owner: m[1], repo: m[2], number: Number(m[3]) };
  }

  const short = /^(?:([^/#\s]+)\/)?([^/#\s]+)#([0-9]+)$/.exec(value);
  if (!short || !NUMBER.test(short[3])) return null;
  const owner = short[1] ?? home?.owner;
  if (typeof owner !== "string" || !validName(owner, short[2])) return null;
  return { owner, repo: short[2], number: Number(short[3]) };
}

/** Whether a parsed reference names the target repository (GitHub names are case-insensitive). */
export function isHomeReference(ref, home) {
  return ref !== null && ref.owner.toLowerCase() === String(home?.owner).toLowerCase() && ref.repo.toLowerCase() === String(home?.repo).toLowerCase();
}
