export const API_BASE_URL =
  (window as typeof window & { API_BASE_URL?: string }).API_BASE_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  "http://localhost:8080";
