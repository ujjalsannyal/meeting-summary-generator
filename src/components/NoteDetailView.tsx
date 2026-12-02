import { useState } from "react";
import {
  ArrowLeft,
  Star,
  Mic,
  Copy,
  Check,
  Download,
  RefreshCw,
  Trash2,
  Bookmark,
  Plus,
  Search,
  Loader2,
  AlertCircle,
} from "lucide-react";
import {
  MeetingNote,
  NoteDetailTab,
  StructuredNotesPayload,
} from "../types/meeting";
import {
  countWords,
  formatDuration,
  formatDurationHuman,
  formatMeetingDate,
  generateId,
} from "../lib/storage";
import { meetingToMarkdown } from "../lib/markdown";
import { HighlightText } from "./HighlightText";

interface NoteDetailViewProps {
  meeting: MeetingNote;
  globalQuery: string;
  onBack: () => void;
  onUpdate: (updated: MeetingNote) => void;
  onDelete: (id: string) => void;
  onResumeRecording: (meeting: MeetingNote) => void;
}

export function NoteDetailView({
  meeting,
  globalQuery,
  onBack,
  onUpdate,
  onDelete,
  onResumeRecording,
}: NoteDetailViewProps) {
  const [activeTab, setActiveTab] = useState<NoteDetailTab>("notes");
  const [localFilter, setLocalFilter] = useState("");
  const [copied, setCopied] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [regenError, setRegenError] = useState<string | null>(null);
  const [newActionTask, setNewActionTask] = useState("");

  const effectiveQuery = localFilter.trim() || globalQuery.trim();
  const wordTotal = countWords(
    meeting.segments.length > 0
      ? meeting.segments.map((s) => s.text).join(" ")
      : meeting.rawTranscript
  );

  const handleToggleStar = () => {
    onUpdate({
      ...meeting,
      starred: !meeting.starred,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleTitleChange = (title: string) => {
    onUpdate({
      ...meeting,
      title,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleToggleAction = (actionId: string) => {
    onUpdate({
      ...meeting,
      actionItems: meeting.actionItems.map((item) =>
        item.id === actionId ? { ...item, completed: !item.completed } : item
      ),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleAddAction = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newActionTask.trim();
    if (!trimmed) return;
    onUpdate({
      ...meeting,
      actionItems: [
        ...meeting.actionItems,
        {
          id: generateId(),
          task: trimmed,
          owner: "Unassigned",
          dueHint: "",
          completed: false,
        },
      ],
      updatedAt: new Date().toISOString(),
    });
    setNewActionTask("");
  };

  const handleToggleBookmark = (segmentId: string) => {
    onUpdate({
      ...meeting,
      segments: meeting.segments.map((seg) =>
        seg.id === segmentId ? { ...seg, bookmarked: !seg.bookmarked } : seg
      ),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleCopyMarkdown = async () => {
    const md = meetingToMarkdown(meeting);
    try {
      await navigator.clipboard.writeText(md);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadMarkdown = () => {
    const md = meetingToMarkdown(meeting);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const slug = (meeting.title || "meeting-notes")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
    a.href = url;
    a.download = `${slug || "meeting-notes"}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRegenerateNotes = async () => {
    const transcript =
      meeting.segments.length > 0
        ? meeting.segments.map((s) => s.text).join("\n\n")
        : meeting.rawTranscript;
    if (!transcript.trim()) return;

    setIsRegenerating(true);
    setRegenError(null);

    try {
      const res = await fetch("/api/notes/structure", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcript,
          durationSeconds: meeting.durationSeconds,
          existingTitle: meeting.title,
        }),
      });
      const data = (await res.json()) as StructuredNotesPayload & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Could not regenerate structured notes.");
      }

      onUpdate({
        ...meeting,
        title: data.title || meeting.title,
        summary: data.summary || meeting.summary,
        keyPoints: Array.isArray(data.keyPoints) ? data.keyPoints : [],
        decisions: Array.isArray(data.decisions) ? data.decisions : [],
        actionItems: Array.isArray(data.actionItems)
          ? data.actionItems.map((item) => ({
              id: generateId(),
              task: item.task,
              owner: item.owner || "Unassigned",
              dueHint: item.dueHint || "",
              completed: false,
            }))
          : [],
        topics: Array.isArray(data.topics) ? data.topics : [],
        status: "completed",
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      setRegenError(
        err instanceof Error ? err.message : "Failed to regenerate notes."
      );
    } finally {
      setIsRegenerating(false);
    }
  };

  const filteredSegments = localFilter.trim()
    ? meeting.segments.filter((seg) =>
        seg.text.toLowerCase().includes(localFilter.trim().toLowerCase())
      )
    : meeting.segments;

  const showNotesPane = activeTab === "notes" || activeTab === "split";
  const showTranscriptPane = activeTab === "transcript" || activeTab === "split";

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-5 sm:py-8 pb-24 lg:pb-12">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-zinc-200 dark:border-zinc-800">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="lg:hidden min-h-[44px] min-w-[44px] -ml-2 px-2 rounded-lg flex items-center gap-1.5 text-sm font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Notes</span>
          </button>

          <button
            type="button"
            onClick={() => onResumeRecording(meeting)}
            className="min-h-[40px] px-3.5 rounded-lg text-xs font-medium bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Mic className="w-3.5 h-3.5" />
            <span>Resume Listening</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={handleToggleStar}
            aria-label={meeting.starred ? "Remove star" : "Star meeting"}
            className={`min-h-[40px] min-w-[40px] px-2.5 rounded-lg border transition-colors inline-flex items-center justify-center cursor-pointer ${
              meeting.starred
                ? "border-amber-300 bg-amber-50 text-amber-600 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-400"
                : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
            }`}
          >
            <Star className={`w-4 h-4 ${meeting.starred ? "fill-current" : ""}`} />
          </button>

          <button
            type="button"
            onClick={handleRegenerateNotes}
            disabled={isRegenerating}
            title="Regenerate structured notes from transcript"
            className="min-h-[40px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {isRegenerating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">Refresh Notes</span>
          </button>

          <button
            type="button"
            onClick={handleCopyMarkdown}
            title="Copy Markdown"
            className="min-h-[40px] min-w-[40px] px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors inline-flex items-center justify-center gap-1.5 text-xs font-medium cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span className="hidden sm:inline">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Copy</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadMarkdown}
            aria-label="Download Markdown"
            title="Download .md"
            className="min-h-[40px] min-w-[40px] px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors inline-flex items-center justify-center cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
          </button>

          {confirmDelete ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onDelete(meeting.id)}
                className="min-h-[40px] px-3 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700 cursor-pointer whitespace-nowrap"
              >
                Confirm Delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="min-h-[40px] px-2.5 rounded-lg text-xs text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              aria-label="Delete meeting"
              className="min-h-[40px] min-w-[40px] px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-500 hover:text-red-600 dark:hover:text-red-400 transition-colors inline-flex items-center justify-center cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Title & Clean Unboxed Metadata */}
      <div className="pt-6 pb-5">
        <input
          type="text"
          value={meeting.title}
          onChange={(e) => handleTitleChange(e.target.value)}
          aria-label="Meeting title"
          className="w-full text-2xl sm:text-3xl font-display font-semibold tracking-tight bg-transparent text-zinc-900 dark:text-zinc-100 focus:outline-none"
        />

        <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
          <span>{formatMeetingDate(meeting.createdAt)}</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {formatDurationHuman(meeting.durationSeconds)}
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{wordTotal.toLocaleString()} words</span>
          {meeting.topics.length > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-zinc-600 dark:text-zinc-300">
                {meeting.topics.join(", ")}
              </span>
            </>
          )}
        </div>
      </div>

      {regenError && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-sm text-red-700 dark:text-red-300"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{regenError}</span>
        </div>
      )}

      {/* Segmented View Switcher */}
      <div className="flex items-center justify-between gap-4 pb-6 border-b border-zinc-200 dark:border-zinc-800">
        <div className="inline-flex items-center gap-1 p-1 bg-zinc-200/70 dark:bg-zinc-900 rounded-xl">
          <button
            type="button"
            onClick={() => setActiveTab("notes")}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === "notes"
                ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs"
                : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
            }`}
          >
            Structured Notes
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("transcript")}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === "transcript"
                ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs"
                : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
            }`}
          >
            Full Transcript
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("split")}
            className={`hidden xl:inline-flex px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === "split"
                ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs"
                : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
            }`}
          >
            Side by Side
          </button>
        </div>

        {showTranscriptPane && (
          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={localFilter}
              onChange={(e) => setLocalFilter(e.target.value)}
              placeholder="Find in transcript…"
              aria-label="Find in transcript"
              className="w-full h-9 pl-8 pr-3 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        )}
      </div>

      {/* Main Content */}
      <div
        className={`pt-6 ${
          activeTab === "split"
            ? "grid xl:grid-cols-2 gap-8 items-start"
            : "space-y-8"
        }`}
      >
        {showNotesPane && (
          <div className="space-y-8">
            {/* Summary */}
            <section>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-2.5">
                Summary
              </h2>
              <p className="text-[15px] leading-relaxed text-zinc-700 dark:text-zinc-300">
                <HighlightText
                  text={meeting.summary || "No summary generated yet."}
                  query={effectiveQuery}
                />
              </p>
            </section>

            {/* Action Items */}
            <section className="pt-6 border-t border-zinc-200 dark:border-zinc-800">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Action Items
                </h2>
                <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                  {meeting.actionItems.filter((a) => a.completed).length} /{" "}
                  {meeting.actionItems.length} done
                </span>
              </div>

              {meeting.actionItems.length === 0 ? (
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  No action items identified. Add one below if needed.
                </p>
              ) : (
                <ul className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
                  {meeting.actionItems.map((item) => (
                    <li key={item.id}>
                      <label className="min-h-[44px] py-2.5 flex items-start gap-3 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={item.completed}
                          onChange={() => handleToggleAction(item.id)}
                          className="mt-1 w-4 h-4 rounded border-zinc-300 dark:border-zinc-700 text-blue-600 focus:ring-blue-600 cursor-pointer"
                        />
                        <div className="flex-1 min-w-0">
                          <div
                            className={`text-[15px] leading-snug ${
                              item.completed
                                ? "line-through text-zinc-400 dark:text-zinc-500"
                                : "text-zinc-900 dark:text-zinc-100"
                            }`}
                          >
                            <HighlightText text={item.task} query={effectiveQuery} />
                          </div>
                          {(item.owner || item.dueHint) && (
                            <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-2">
                              {item.owner && <span>{item.owner}</span>}
                              {item.owner && item.dueHint && (
                                <span aria-hidden="true">·</span>
                              )}
                              {item.dueHint && <span>{item.dueHint}</span>}
                            </div>
                          )}
                        </div>
                      </label>
                    </li>
                  ))}
                </ul>
              )}

              <form onSubmit={handleAddAction} className="mt-3 flex items-center gap-2">
                <input
                  type="text"
                  value={newActionTask}
                  onChange={(e) => setNewActionTask(e.target.value)}
                  placeholder="Add an action item…"
                  aria-label="New action item"
                  className="flex-1 h-10 px-3 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="submit"
                  disabled={!newActionTask.trim()}
                  className="h-10 px-3.5 rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-xs font-medium hover:bg-zinc-800 dark:hover:bg-zinc-200 transition-colors inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </form>
            </section>

            {/* Key Takeaways */}
            {meeting.keyPoints.length > 0 && (
              <section className="pt-6 border-t border-zinc-200 dark:border-zinc-800">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-3">
                  Key Takeaways
                </h2>
                <ul className="space-y-2.5">
                  {meeting.keyPoints.map((point, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-3 text-[15px] leading-relaxed text-zinc-700 dark:text-zinc-300"
                    >
                      <span className="font-mono text-xs tabular-nums text-zinc-400 mt-1 shrink-0">
                        {String(idx + 1).padStart(2, "0")}.
                      </span>
                      <span>
                        <HighlightText text={point} query={effectiveQuery} />
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Decisions */}
            {meeting.decisions.length > 0 && (
              <section className="pt-6 border-t border-zinc-200 dark:border-zinc-800">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-3">
                  Decisions
                </h2>
                <ul className="space-y-2">
                  {meeting.decisions.map((decision, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 text-[15px] leading-relaxed text-zinc-800 dark:text-zinc-200"
                    >
                      <span className="text-zinc-400 mt-0.5" aria-hidden="true">
                        —
                      </span>
                      <span>
                        <HighlightText text={decision} query={effectiveQuery} />
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}

        {showTranscriptPane && (
          <section
            className={
              activeTab === "split"
                ? "xl:pl-8 xl:border-l border-zinc-200 dark:border-zinc-800"
                : ""
            }
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Transcript
              </h2>
              <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                {filteredSegments.length} segments
              </span>
            </div>

            {filteredSegments.length === 0 ? (
              <p className="text-sm text-zinc-500 dark:text-zinc-400 py-6">
                {localFilter.trim()
                  ? `No transcript lines matching "${localFilter}".`
                  : meeting.rawTranscript || "No transcript segments recorded."}
              </p>
            ) : (
              <div className="space-y-4">
                {filteredSegments.map((seg) => (
                  <div
                    key={seg.id}
                    className={`group flex items-start gap-3 py-1.5 rounded-lg transition-colors ${
                      seg.bookmarked
                        ? "bg-blue-50/70 dark:bg-blue-950/30 px-3 -mx-3"
                        : ""
                    }`}
                  >
                    <span className="mt-1 font-mono text-xs tabular-nums text-zinc-400 dark:text-zinc-500 shrink-0">
                      {formatDuration(seg.timestampSeconds)}
                    </span>
                    <p className="flex-1 text-[15px] leading-relaxed text-zinc-800 dark:text-zinc-200">
                      <HighlightText text={seg.text} query={effectiveQuery} />
                    </p>
                    <button
                      type="button"
                      onClick={() => handleToggleBookmark(seg.id)}
                      aria-label={
                        seg.bookmarked ? "Remove bookmark" : "Bookmark moment"
                      }
                      className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-md transition-opacity cursor-pointer ${
                        seg.bookmarked
                          ? "text-blue-600 dark:text-blue-400 opacity-100"
                          : "text-zinc-400 opacity-60 sm:opacity-0 sm:group-hover:opacity-100 hover:text-zinc-700 dark:hover:text-zinc-200"
                      }`}
                    >
                      <Bookmark
                        className={`w-3.5 h-3.5 ${seg.bookmarked ? "fill-current" : ""}`}
                      />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
