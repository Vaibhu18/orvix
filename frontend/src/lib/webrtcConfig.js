export function getFallbackIceServers() {
  const stunEnv = import.meta.env.VITE_STUN_URLS || "stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302";
  const servers = stunEnv
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((urls) => ({ urls }));

  if (import.meta.env.VITE_TURN_URL) {
    const turn = { urls: import.meta.env.VITE_TURN_URL };
    if (import.meta.env.VITE_TURN_USERNAME) turn.username = import.meta.env.VITE_TURN_USERNAME;
    if (import.meta.env.VITE_TURN_CREDENTIAL) turn.credential = import.meta.env.VITE_TURN_CREDENTIAL;
    servers.push(turn);
  }
  return servers;
}
