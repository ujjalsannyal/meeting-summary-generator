import { useState } from "react";
import { ArrowUpRight, CheckSquare } from "lucide-react";
import { MeetingNote } from "../types/meeting";
import { formatMeetingDate } from "../lib/storage";

interface ActionsDashboardProps {
  meetings: MeetingNote[];
  onToggleAction: (meetingId: string, actionId: string) => void;
  onOpenMeeting: (meetingId: string) => void;
}

export function ActionsDashboard({
  meetings,
  onToggleAction,
  onOpenMeeting,
}: ActionsDashboardProps) {
  const [filter, setFilter] = useState<"open" | "completed" | "all">("open");

  const allEntries = meetings.flatMap((m) =>
    m.actionItems.map((item) => ({
      meetingId: m.id,
      meetingTitle: m.title,
      meetingDate: m.createdAt,
      item,
    }))
  );

  const visible = allEntries.filter((entry) => {
    if (filter === "open") return !entry.item.completed;
    if (filter === "completed") return entry.item.completed;
    return true;
  });

  const openCount = allEntries.filter((e) => !e.item.completed).length;
  const doneCount = allEntries.filter((e) => e.item.completed).length;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-8 py-6 sm:py-10 pb-24 lg:pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Action Items
          </h1>
          <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400 tabular-nums">
            {openCount} open · {doneCount} completed across {meetings.length} meetings
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-zinc-200/70 dark:bg-zinc-900 rounded-xl self-start">
          {(["open", "completed", "all"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg capitalize transition-colors cursor-pointer ${
                filter === tab
                  ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs"
                  : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="py-16 text-center">
          <CheckSquare className="w-8 h-8 text-zinc-400 mx-auto mb-3" />
          <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
            {allEntries.length === 0
              ? "No action items captured yet."
              : filter === "open"
                ? "All caught up. No open action items remaining."
                : "No completed action items yet."}
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {visible.map(({ meetingId, meetingTitle, meetingDate, item }) => (
            <li
              key={`${meetingId}-${item.id}`}
              className="py-3.5 flex items-start justify-between gap-3"
            >
              <label className="flex items-start gap-3 flex-1 min-w-0 cursor-pointer min-h-[44px]">
                <input
                  type="checkbox"
                  checked={item.completed}
                  onChange={() => onToggleAction(meetingId, item.id)}
                  className="mt-1 w-4 h-4 rounded border-zinc-300 dark:border-zinc-700 text-blue-600 focus:ring-blue-600 cursor-pointer"
                />
                <div className="min-w-0">
                  <div
                    className={`text-[15px] leading-snug ${
                      item.completed
                        ? "line-through text-zinc-400 dark:text-zinc-500"
                        : "text-zinc-900 dark:text-zinc-100"
                    }`}
                  >
                    {item.task}
                  </div>
                  <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span>{meetingTitle}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatMeetingDate(meetingDate)}</span>
                    {item.owner && item.owner !== "Unassigned" && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{item.owner}</span>
                      </>
                    )}
                    {item.dueHint && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{item.dueHint}</span>
                      </>
                    )}
                  </div>
                </div>
              </label>

              <button
                type="button"
                onClick={() => onOpenMeeting(meetingId)}
                aria-label={`Open ${meetingTitle}`}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
              >
                <ArrowUpRight className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
