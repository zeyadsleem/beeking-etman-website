/**
 * Retired WebGL honey-jar scene (Kit 3 migration, 2026-12-20).
 *
 * `HoneyScene` is not mounted anywhere in the storefront, so the three.js
 * implementation — and the gsap/lottie-web/three dependencies it was the
 * last consumer of — were removed instead of being carried through the
 * upgrade. The snapshot-push route cannot delete files from the repo, so
 * this stub keeps the module (and HoneyScene's dynamic import) valid while
 * reporting the scene as unavailable, which is exactly the fallback path
 * HoneyScene already handles. Delete both files in a real git commit.
 */
export async function createHoneyStudio(
  _container: HTMLElement,
  _getProgress: () => number,
  onUnavailable: () => void,
  _onFirstFrame: () => void,
): Promise<{ destroy: () => void }> {
  onUnavailable();
  return { destroy: () => {} };
}
