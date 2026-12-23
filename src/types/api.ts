// Leaderboard / feedback API contracts. These DTOs pin down the request and
// response shapes used by src/services/leaderboard.ts so the client<->Cloudflare
// Worker boundary is explicit. leaderboard.js itself sanitizes and validates;
// these types describe the agreed wire format.

export interface LeaderboardEntry {
  name: string;
  score: number;
  at: string;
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
