import { MeetingNote } from "../types/meeting";

export interface SearchMatch {
  meeting: MeetingNote;
  score: number;
  snippet: string | null;
  matchedIn: string[];
}

export interface TextToken {
  text: string;
  match: boolean;
}

function buildSnippet(source: string, queryLower: string): string {
  const idx = source.toLowerCase().indexOf(queryLower);
  if (idx === -1) return source.slice(0, 110);
  const start = Math.max(0, idx - 42);
  const end = Math.min(source.length, idx + queryLower.length + 68);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < source.length ? "…" : "";
  return `${prefix}${source.slice(start, end).trim()}${suffix}`;
}

export function searchMeetings(meetings: MeetingNote[], rawQuery: string): SearchMatch[] {
  const query = rawQuery.trim().toLowerCase();
  if (!query) {
    return meetings.map((meeting) => ({
      meeting,
      score: 0,
      snippet: null,
      matchedIn: [],
    }));
  }

  const terms = query.split(/\s+/).filter(Boolean);
  const results: SearchMatch[] = [];

  for (const meeting of meetings) {
    let score = 0;
    const matchedIn: string[] = [];
    let bestSnippet: string | null = null;

    const titleLower = meeting.title.toLowerCase();
    const summaryLower = meeting.summary.toLowerCase();
    const topicsJoined = meeting.topics.join(" ").toLowerCase();
    const keyPointsJoined = meeting.keyPoints.join(" ").toLowerCase();
    const decisionsJoined = meeting.decisions.join(" ").toLowerCase();
    const actionsJoined = meeting.actionItems
      .map((a) => `${a.task} ${a.owner} ${a.dueHint}`)
      .join(" ")
      .toLowerCase();
    const transcriptText =
      meeting.segments.length > 0
        ? meeting.segments.map((s) => s.text).join(" ")
        : meeting.rawTranscript;
    const transcriptLower = transcriptText.toLowerCase();

    const combined = `${titleLower} ${summaryLower} ${topicsJoined} ${keyPointsJoined} ${decisionsJoined} ${actionsJoined} ${transcriptLower}`;
    const allTermsPresent = terms.every((t) => combined.includes(t));
    if (!allTermsPresent) continue;

    if (titleLower.includes(query)) {
      score += 10;
      matchedIn.push("Title");
    } else if (terms.some((t) => titleLower.includes(t))) {
      score += 6;
      matchedIn.push("Title");
    }

    if (topicsJoined.includes(query) || terms.some((t) => topicsJoined.includes(t))) {
      score += 5;
      matchedIn.push("Topics");
    }

    if (summaryLower.includes(query) || terms.some((t) => summaryLower.includes(t))) {
      score += 4;
      matchedIn.push("Summary");
      if (!bestSnippet) {
        const firstTerm = terms.find((t) => summaryLower.includes(t)) ?? query;
        bestSnippet = buildSnippet(meeting.summary, firstTerm);
      }
    }

    if (actionsJoined.includes(query) || terms.some((t) => actionsJoined.includes(t))) {
      score += 4;
      matchedIn.push("Action items");
      if (!bestSnippet) {
        const matchedAction = meeting.actionItems.find((a) =>
          terms.some((t) => `${a.task} ${a.owner}`.toLowerCase().includes(t))
        );
        if (matchedAction) {
          bestSnippet = `Action: ${matchedAction.task}`;
        }
      }
    }

    if (keyPointsJoined.includes(query) || terms.some((t) => keyPointsJoined.includes(t))) {
      score += 3;
      matchedIn.push("Key points");
      if (!bestSnippet) {
        const pt = meeting.keyPoints.find((k) =>
          terms.some((t) => k.toLowerCase().includes(t))
        );
        if (pt) bestSnippet = pt;
      }
    }

    if (decisionsJoined.includes(query) || terms.some((t) => decisionsJoined.includes(t))) {
      score += 3;
      matchedIn.push("Decisions");
    }

    if (transcriptLower.includes(query) || terms.some((t) => transcriptLower.includes(t))) {
      score += 2;
      matchedIn.push("Transcript");
      if (!bestSnippet) {
        const firstTerm = terms.find((t) => transcriptLower.includes(t)) ?? query;
        bestSnippet = buildSnippet(transcriptText, firstTerm);
      }
    }

    results.push({
      meeting,
      score,
      snippet: bestSnippet,
      matchedIn,
    });
  }

  return results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return new Date(b.meeting.createdAt).getTime() - new Date(a.meeting.createdAt).getTime();
  });
}

export function tokenizeHighlight(text: string, rawQuery: string): TextToken[] {
  const query = rawQuery.trim();
  if (!query || !text) return [{ text, match: false }];

  const terms = Array.from(
    new Set(
      query
        .split(/\s+/)
        .map((t) => t.trim())
        .filter((t) => t.length > 0)
    )
  );
  if (terms.length === 0) return [{ text, match: false }];

  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const regex = new RegExp(`(${escaped.join("|")})`, "gi");
  const parts = text.split(regex);

  return parts
    .filter((part) => part.length > 0)
    .map((part) => ({
      text: part,
      match: terms.some((t) => part.toLowerCase() === t.toLowerCase()),
    }));
}
