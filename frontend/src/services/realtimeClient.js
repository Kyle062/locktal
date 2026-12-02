const API_URL = "http://127.0.0.1:8000";
const WS_URL = API_URL.replace(/^http/, "ws");

const listeners = new Set();

let socket = null;
let sessionToken = null;
let shouldConnect = false;
let retryTimer = null;
let retryDelay = 1000;
let heartbeat = null;
let status = "idle";

function emit(event) {
  listeners.forEach((listener) => {
    try {
      listener(event);
    } catch {
      // A broken listener should not stop the others.
    }
  });
}

function setStatus(nextStatus) {
  if (status === nextStatus) return;

  status = nextStatus;
  emit({ type: "realtime_status", status: nextStatus });
}

function clearHeartbeat() {
  if (heartbeat !== null) {
    window.clearInterval(heartbeat);
    heartbeat = null;
  }
}

function scheduleReconnect() {
  if (!shouldConnect || retryTimer !== null) return;

  setStatus("reconnecting");

  retryTimer = window.setTimeout(() => {
    retryTimer = null;
    openSocket();
  }, retryDelay);

  retryDelay = Math.min(retryDelay * 2, 15000);
}

function openSocket() {
  if (!shouldConnect || !sessionToken) return;
  if (socket && socket.readyState !== WebSocket.CLOSED) return;

  setStatus("connecting");

  const url = `${WS_URL}/ws?token=${encodeURIComponent(sessionToken)}`;
  const nextSocket = new WebSocket(url);
  socket = nextSocket;

  nextSocket.onopen = () => {
    retryDelay = 1000;
    setStatus("connected");
    clearHeartbeat();
    heartbeat = window.setInterval(() => {
      if (nextSocket.readyState === WebSocket.OPEN) {
        nextSocket.send("ping");
      }
    }, 25000);
  };

  nextSocket.onmessage = (message) => {
    try {
      emit(JSON.parse(message.data));
    } catch {
      // Ignore malformed frames.
    }
  };

  nextSocket.onclose = (event) => {
    clearHeartbeat();
    if (socket === nextSocket) socket = null;
    if (event.code === 4401 || event.code === 1008) {
      shouldConnect = false;
      setStatus("idle");
      emit({ type: "realtime_unauthorized" });
      return;
    }
    scheduleReconnect();
  };

  nextSocket.onerror = () => {
    if (nextSocket.readyState !== WebSocket.CLOSED) {
      nextSocket.close();
    }
  };
}

export function connectRealtime(token) {
  if (!token) return;

  sessionToken = token;
  shouldConnect = true;

  if (socket && socket.readyState === WebSocket.OPEN) return;

  openSocket();
}

export function getRealtimeStatus() {
  return status;
}

export function disconnectRealtime() {
  shouldConnect = false;
  sessionToken = null;
  retryDelay = 1000;
  clearHeartbeat();
  status = "idle";

  if (retryTimer !== null) {
    window.clearTimeout(retryTimer);
    retryTimer = null;
  }

  if (socket) {
    const closing = socket;
    socket = null;
    closing.close();
  }
}

export function subscribeRealtime(listener) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}
