import { API_BASE_URL } from "./config";

export type Story = {
  id: string;
  status: "generating_text" | "generating_audio" | "ready" | "error";
  theme: string;
  ageGroup: string;
  style: string;
  duration: string;
  narrator: string;
  moral?: string | null;
  ending: string;
  text?: string | null;
  audioPath?: string | null;
  errorMessage?: string | null;
  createdAt: string;
};

export async function telegramAuth(initData: string) {
  const response = await fetch(`${API_BASE_URL}/api/auth/telegram`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ initData })
  });
  if (!response.ok) {
    throw new Error(`Auth failed: ${response.status}`);
  }
  return (await response.json()) as { token: string; premiumUntil?: string };
}

export async function createStory(token: string, payload: Record<string, string>) {
  const response = await fetch(`${API_BASE_URL}/api/stories`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify(payload)
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText);
  }
  return (await response.json()) as { id: string; status: Story["status"] };
}

export async function fetchStories(token: string) {
  const response = await fetch(`${API_BASE_URL}/api/stories`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!response.ok) {
    throw new Error(`Failed: ${response.status}`);
  }
  return (await response.json()) as Story[];
}

export async function fetchStory(token: string, id: string) {
  const response = await fetch(`${API_BASE_URL}/api/stories/${id}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!response.ok) {
    throw new Error(`Failed: ${response.status}`);
  }
  return (await response.json()) as Story;
}

export function audioUrl(id: string) {
  return `${API_BASE_URL}/api/stories/${id}/audio`;
}
