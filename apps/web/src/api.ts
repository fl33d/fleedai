export const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, init);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = typeof body.detail === "string" ? body.detail : `Request failed (${response.status})`;
    throw new Error(message);
  }
  return body as T;
}

export type RunResult = {
  id: string;
  prompt: string;
  mode: string;
  status: string;
  answer: string;
  error: string;
  critique?: string;
  plan: Array<{ role: string; task: string; search_queries?: string[] }>;
  worker_results: Array<{ worker: string; assignment: string; output: string; model?: string; sources?: Array<{ title: string; url: string; content?: string }> }>;
  events: Array<{ stage: string; status: string; detail: string; model?: string }>;
  sources: Array<{ title: string; url: string; content?: string }>;
  included_memory_count: number;
  created_at?: string;
};

export type MemoryItem = {
  id: string;
  title: string;
  content: string;
  status: string;
  external_allowed: boolean;
  created_at?: string;
};

export const api = {
  status: () => request<any>("/api/status"),
  runs: () => request<{ data: RunResult[] }>("/api/runs"),
  memories: (status = "pending") => request<{ data: MemoryItem[] }>(`/api/memories?status_filter=${status}`),
  imports: () => request<{ data: Array<any> }>("/api/imports"),
  run: (payload: { prompt: string; mode: string; model_strategy: string; include_memory: boolean }) =>
    request<RunResult>("/api/runs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }),
  reviewMemory: (id: string, approved: boolean, externalAllowed: boolean) =>
    request<any>(`/api/memories/${id}/review`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ approved, external_allowed: externalAllowed }) }),
  importChatGPT: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<any>("/api/import/chatgpt", { method: "POST", body: form });
  },
};
