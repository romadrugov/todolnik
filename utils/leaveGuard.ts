/** Lets an editor with unsaved changes hold the "back" of the browser and of the phone. */
type Guard = { isHolding: () => boolean; onHeld: () => void; state: unknown; href: string };
let guard: Guard | null = null;
let skipsHashChange = false;

/** The current history entry stays open while `isHolding` says so. Returns the way to take the guard off. */
export function guardBack(isHolding: () => boolean, onHeld: () => void): () => void {
    const own: Guard = { isHolding, onHeld, state: window.history.state, href: window.location.href };
    guard = own;
    return () => { if (guard === own) guard = null; };
}
/** An editor with unsaved changes is open. */
export const isHeld = (): boolean => !!guard?.isHolding();
/** First thing on `popstate`: true means that the step back was undone and the app must not follow it. */
export function holdsBack(): boolean {
    if (!guard?.isHolding()) return false;
    skipsHashChange = window.location.hash !== new URL(guard.href).hash;
    window.history.pushState(guard.state, '', guard.href);
    guard.onHeld();
    return true;
}
/** The browser reports the undone step once more as a `hashchange`. */
export function holdsHashChange(): boolean {
    const isSkipped = skipsHashChange;
    skipsHashChange = false;
    return isSkipped;
}
