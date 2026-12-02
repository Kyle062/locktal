export const API_URL = "http://127.0.0.1:8000";

export function authHeaders(token, json = false) {
  return {
    ...(json ? { "Content-Type": "application/json" } : {}),
    Authorization: `Bearer ${token}`,
  };
}

export async function readResponse(response, fallback = "Request failed.") {
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const detail = typeof data.detail === "string" ? data.detail : "";
    const error = new Error(detail || fallback);
    error.status = response.status;
    throw error;
  }

  return data;
}

export async function request(
  path,
  { token, method = "GET", body, fallback = "Request failed." } = {},
) {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: body
      ? authHeaders(token, true)
      : token
        ? authHeaders(token)
        : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

  return readResponse(response, fallback);
}
