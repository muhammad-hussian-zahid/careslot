/** Tells the rest of the page that the assistant changed something: who is signed in, or their visits. */
type AppEvent = "session" | "visits";

export const emitAppEvent = (name: AppEvent) => window.dispatchEvent(new Event(`careslot:${name}`));

export function onAppEvent(name: AppEvent, listener: () => void): () => void {
  window.addEventListener(`careslot:${name}`, listener);
  return () => window.removeEventListener(`careslot:${name}`, listener);
}
