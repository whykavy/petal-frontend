export const API_BASE_URL =
  process.env.NEXT_PUBLIC_BACKEND_BASE_URL ?? "http://127.0.0.1:8000";

export type RankedLead = {
  company_name: string;
  website: string | null;
  industry: string | null;
  company_size: string | null;
  location: string | null;
  contact_person: string | null;
  contact_title: string | null;
  email: string | null;
  linkedin_url: string | null;
  score: number;
  match_reasons: string[];
  rank: number;
};

export type StartLeadSessionRequest = {
  early_customer: string;
  product_description: string;
  max_leads?: number;
};

export type StartLeadSessionResponse = {
  session_id: string;
  follow_up_questions: string[];
};

export type SubmitLeadSessionAnswersRequest = {
  answers: string[];
};

export type LeadSessionResultResponse = {
  session_id: string;
  search_intent: string;
  structured_icp: Record<string, unknown>;
  search_urls: string[];
  leads: RankedLead[];
  spreadsheet_url: string;
};

type ApiErrorShape = { detail?: string };

async function parseOrThrow<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as ApiErrorShape;
      if (body?.detail) {
        message = body.detail;
      }
    } catch {
      // Keep generic message when backend error body is not JSON.
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export async function healthCheck(): Promise<{ status: string }> {
  const res = await fetch(`${API_BASE_URL}/`);
  return parseOrThrow<{ status: string }>(res);
}

export async function startLeadSession(
  payload: StartLeadSessionRequest,
  signal?: AbortSignal
): Promise<StartLeadSessionResponse> {
  const res = await fetch(`${API_BASE_URL}/api/lead-session/start`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  return parseOrThrow<StartLeadSessionResponse>(res);
}

export async function submitLeadSessionAnswers(
  sessionId: string,
  payload: SubmitLeadSessionAnswersRequest,
  signal?: AbortSignal
): Promise<LeadSessionResultResponse> {
  const res = await fetch(`${API_BASE_URL}/api/lead-session/${sessionId}/submit`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  return parseOrThrow<LeadSessionResultResponse>(res);
}

export function getSpreadsheetDownloadUrl(
  spreadsheetUrlOrSessionId: string
): string {
  if (spreadsheetUrlOrSessionId.startsWith("/api/")) {
    return `${API_BASE_URL}${spreadsheetUrlOrSessionId}`;
  }
  return `${API_BASE_URL}/api/lead-session/${spreadsheetUrlOrSessionId}/spreadsheet.csv`;
}
