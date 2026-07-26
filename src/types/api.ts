// Leaderboard / feedback API contracts. These DTOs pin down the request and
// response shapes used by src/leaderboard.js so the client<->Cloudflare
// Worker boundary is explicit. leaderboard.js itself sanitizes and validates;
// these types describe the agreed wire format.

export interface LeaderboardEntry {
  name: string;
  score: number;
  at: string;
}

export interface SubmitScoreResponse {
  ok: boolean;
  rank?: number;
  total?: number;
}

export interface LeaderboardQuery {
  limit?: number;
  fetchFn?: typeof fetch;
}

export interface SubmitScoreRequest {
  name: string;
  score: number;
  fetchFn?: typeof fetch;
}
