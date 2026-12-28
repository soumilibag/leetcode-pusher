// Sends a message to the background worker and unwraps its { ok, value, error } reply.
export async function ask(type, data = {}) {
  const reply = await chrome.runtime.sendMessage({ ...data, type });
  if (!reply?.ok) throw Object.assign(new Error(reply?.error ?? 'The extension did not answer. Try again.'), reply);
  return reply.value;
}
