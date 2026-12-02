const API_URL = "http://127.0.0.1:8000";

export async function findUserByKey(token, key) {
  const response = await fetch(`${API_URL}/users/find`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ key }),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      typeof data.detail === "string"
        ? data.detail
        : "Could not search users.",
    );
  }

  return data;
}

export async function getUserPublicProfile(token, userId) {
  const response = await fetch(
    `${API_URL}/users/${encodeURIComponent(userId)}/public-key`,
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      typeof data.detail === "string"
        ? data.detail
        : "Could not load public key.",
    );
  }

  return data;
}
