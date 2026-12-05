// Shared scratch directories (/tmp, /var/tmp) outlive a run, and a later run
// that lists them can read what an earlier one left: one EV-1 full run was
// invalidated that way. A run's own TMPDIR covers tools that honour it; this
// covers the literal /tmp paths an agent writes to anyway.

import { existsSync, lstatSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import { DEFAULT_SCRATCH_ROOTS } from './contamination-audit.mjs';

function realRoot(root) {
  try {
    return realpathSync(root);
  } catch {
    return null;
  }
}

/** The top-level entry names under each scratch root, keyed by the root's real path. */
export function snapshotScratch(roots = DEFAULT_SCRATCH_ROOTS) {
  const snapshot = new Map();
  for (const root of roots) {
    const real = realRoot(root);
    if (real && existsSync(real)) snapshot.set(real, new Set(readdirSync(real)));
  }
  return snapshot;
}

/**
 * Removes the top-level scratch entries covering `writes` (real paths, as the
 * contamination audit records them) that were absent from `snapshot`, taken
 * before the run started. An entry that already existed is never touched,
 * even when the run wrote inside it, and a symlink is removed, not followed.
 * Runs must be sequential: an entry another run created after the snapshot
 * and this run also wrote would be removed under it.
 */
export function removeRunScratch(writes, snapshot) {
  const removed = new Set();
  for (const path of writes) {
    for (const [root, before] of snapshot) {
      const rel = relative(root, path);
      if (rel === '' || rel.startsWith('..') || rel.startsWith(sep)) continue;
      const name = rel.split(sep)[0];
      const entry = join(root, name);
      if (before.has(name) || removed.has(entry)) continue;
      try {
        lstatSync(entry);
      } catch {
        continue;
      }
      rmSync(entry, { recursive: true, force: true });
      removed.add(entry);
    }
  }
  return [...removed];
}
