// Bind the response to this specific sandbox document, even if its window navigates.
export function rosterChannel(frame, accountId, client) {
  let pending;
  function cancel() {
    if (!pending) return;
    pending.controller.abort();
    pending.port.close();
    clearTimeout(pending.timer);
    pending = undefined;
  }
  async function receive(event) {
    if (!frame || !accountId || event.source !== frame.contentWindow ||
        event.origin !== 'null' || event.data !== 'resident-book:roster' ||
        event.ports.length !== 1) return;
    const port = event.ports[0];
    if (pending) { port.close(); return; }
    const controller = new AbortController();
    const request = { port, controller, timer: setTimeout(cancel, 9000) };
    pending = request;
    try {
      const {data,error} = await client.rpc('rc_my_logbook_roster').abortSignal(controller.signal);
      if (pending !== request) return;
      port.postMessage(!error && data?.owner === accountId && typeof data.payload === 'string'
        && data.payload.length <= 250000 ? data.payload : null);
    } catch {
      if (pending === request) port.postMessage(null);
    } finally {
      if (pending === request) cancel();
    }
  }
  window.addEventListener('message',receive);
  return () => { window.removeEventListener('message',receive); cancel(); };
}
