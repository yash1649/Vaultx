let token = null;
export const setToken = (t) => (token = t);

async function request(path, { method = "GET", json, form, raw } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let body;
  if (json) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(json);
  } else if (form) {
    body = form; // browser sets multipart boundary
  }
  const res = await fetch("/api" + path, { method, headers, body });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return raw ? res.arrayBuffer() : res.json();
}

const query = (obj) => new URLSearchParams(Object.entries(obj).filter(([, v]) => v)).toString();
const send = (method) => (path, json) => request(path, { method, json });

export const api = {
  register: (email, authHash) => request("/auth/register", { method: "POST", json: { email, authHash } }),
  login: (email, authHash) => request("/auth/login", { method: "POST", json: { email, authHash } }),

  listFolders: (kind, parent) => request(`/folders?${query({ kind, parent })}`),
  createFolder: (body) => send("POST")("/folders", body),
  updateFolder: (id, body) => send("PATCH")(`/folders/${id}`, body),
  deleteFolder: (id) => request(`/folders/${id}`, { method: "DELETE" }),

  listPasswords: (folder) => request(`/passwords?${query({ folder })}`),
  addPassword: (body) => send("POST")("/passwords", body),
  updatePassword: (id, body) => send("PATCH")(`/passwords/${id}`, body),
  deletePassword: (id) => request(`/passwords/${id}`, { method: "DELETE" }),

  listSecrets: (folder) => request(`/secrets?${query({ folder })}`),
  addSecret: (body) => send("POST")("/secrets", body),
  addSecrets: (folder, items) => send("POST")("/secrets", { folder, items }),
  updateSecret: (id, body) => send("PATCH")(`/secrets/${id}`, body),
  deleteSecret: (id) => request(`/secrets/${id}`, { method: "DELETE" }),

  listDocuments: (folder) => request(`/documents?${query({ folder })}`),
  uploadDocument: (form) => request("/documents", { method: "POST", form }),
  updateDocument: (id, body) => send("PATCH")(`/documents/${id}`, body),
  downloadDocument: (id) => request(`/documents/${id}/download`, { raw: true }),
  deleteDocument: (id) => request(`/documents/${id}`, { method: "DELETE" }),
};
