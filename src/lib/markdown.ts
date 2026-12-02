import { MeetingNote } from "../types/meeting";
import { formatDuration, formatMeetingDate } from "./storage";

export function meetingToMarkdown(meeting: MeetingNote): string {
  const lines: string[] = [];
  lines.push(`# ${meeting.title}`);
  lines.push("");
  const metaParts = [
    formatMeetingDate(meeting.createdAt),
    formatDuration(meeting.durationSeconds),
  ];
  if (meeting.topics.length > 0) {
    metaParts.push(meeting.topics.join(", "));
  }
  lines.push(`*${metaParts.join(" · ")}*`);
  lines.push("");

  if (meeting.summary) {
    lines.push("## Summary");
    lines.push("");
    lines.push(meeting.summary);
    lines.push("");
  }

  if (meeting.actionItems.length > 0) {
    lines.push("## Action Items");
    lines.push("");
    for (const item of meeting.actionItems) {
      const check = item.completed ? "x" : " ";
      const meta = [item.owner, item.dueHint].filter(Boolean).join(" · ");
      lines.push(`- [${check}] ${item.task}${meta ? ` (${meta})` : ""}`);
    }
    lines.push("");
  }

  if (meeting.keyPoints.length > 0) {
    lines.push("## Key Takeaways");
    lines.push("");
    for (const point of meeting.keyPoints) {
      lines.push(`- ${point}`);
    }
    lines.push("");
  }

  if (meeting.decisions.length > 0) {
    lines.push("## Decisions");
    lines.push("");
    for (const decision of meeting.decisions) {
      lines.push(`- ${decision}`);
    }
    lines.push("");
  }

  lines.push("## Full Transcript");
  lines.push("");
  if (meeting.segments.length > 0) {
    for (const seg of meeting.segments) {
      const mark = seg.bookmarked ? " [Bookmarked]" : "";
      lines.push(`**[${formatDuration(seg.timestampSeconds)}]${mark}** ${seg.text}`);
      lines.push("");
    }
  } else if (meeting.rawTranscript) {
    lines.push(meeting.rawTranscript);
    lines.push("");
  }

  return lines.join("\n");
}
