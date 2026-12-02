import { useEffect, useMemo, useRef, useState } from "react";
import {
  Mic,
  Search,
  Star,
  Upload,
  CheckSquare,
  FileText,
  Sun,
  Moon,
  X,
} from "lucide-react";
import {
  LibraryFilter,
  MeetingNote,
  WorkspaceView,
} from "./types/meeting";
import {
  formatDurationHuman,
  formatMeetingDate,
  loadMeetings,
  loadTheme,
  saveMeetings,
  saveTheme,
} from "./lib/storage";
import { searchMeetings } from "./lib/search";
import { HighlightText } from "./components/HighlightText";
import { LiveStudio } from "./components/LiveStudio";
import { ImportAudioView } from "./components/ImportAudioView";
import { NoteDetailView } from "./components/NoteDetailView";
import { ActionsDashboard } from "./components/ActionsDashboard";

export default function App() {
  const [meetings, setMeetings] = useState<MeetingNote[]>(() => loadMeetings());
  const [theme, setTheme] = useState<"light" | "dark">(() => loadTheme());
  const [workspaceView, setWorkspaceView] = useState<WorkspaceView>("library");
  const [selectedMeetingId, setSelectedMeetingId] = useState<string | null>(() => {
    const initial = loadMeetings();
    return initial.length > 0 ? initial[0].id : null;
  });
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [appendTarget, setAppendTarget] = useState<MeetingNote | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [libraryFilter, setLibraryFilter] = useState<LibraryFilter>("all");

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    saveMeetings(meetings);
  }, [meetings]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    saveTheme(theme);

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", theme === "dark" ? "#09090B" : "#F8F8F6");
    }
  }, [theme]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setWorkspaceView("library");
        setMobileDetailOpen(false);
        window.setTimeout(() => {
          searchInputRef.current?.focus();
        }, 20);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const filteredByTab = useMemo(() => {
    return meetings.filter((m) => {
      if (libraryFilter === "starred") return m.starred;
      if (libraryFilter === "actions") {
        return m.actionItems.some((a) => !a.completed);
      }
      return true;
    });
  }, [meetings, libraryFilter]);

  const searchResults = useMemo(() => {
    return searchMeetings(filteredByTab, searchQuery);
  }, [filteredByTab, searchQuery]);

  const selectedMeeting = useMemo(
    () => meetings.find((m) => m.id === selectedMeetingId) ?? null,
    [meetings, selectedMeetingId]
  );

  const openCount = useMemo(
    () =>
      meetings.reduce(
        (acc, m) => acc + m.actionItems.filter((a) => !a.completed).length,
        0
      ),
    [meetings]
  );

  const handleSaveMeeting = (saved: MeetingNote) => {
    setMeetings((prev) => {
      const exists = prev.some((m) => m.id === saved.id);
      if (exists) {
        return prev.map((m) => (m.id === saved.id ? saved : m));
      }
      return [saved, ...prev];
    });
    setAppendTarget(null);
    setSelectedMeetingId(saved.id);
    setWorkspaceView("library");
    setMobileDetailOpen(true);
  };

  const handleUpdateMeeting = (updated: MeetingNote) => {
    setMeetings((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
  };

  const handleDeleteMeeting = (id: string) => {
    setMeetings((prev) => {
      const next = prev.filter((m) => m.id !== id);
      if (selectedMeetingId === id) {
        setSelectedMeetingId(next[0]?.id ?? null);
        setMobileDetailOpen(false);
      }
      return next;
    });
  };

  const handleToggleGlobalAction = (meetingId: string, actionId: string) => {
    setMeetings((prev) =>
      prev.map((m) =>
        m.id === meetingId
          ? {
              ...m,
              actionItems: m.actionItems.map((a) =>
                a.id === actionId ? { ...a, completed: !a.completed } : a
              ),
              updatedAt: new Date().toISOString(),
            }
          : m
      )
    );
  };

  const handleOpenStudio = (target: MeetingNote | null = null) => {
    setAppendTarget(target);
    setWorkspaceView("studio");
  };

  const handleSelectMeeting = (id: string) => {
    setSelectedMeetingId(id);
    setWorkspaceView("library");
    setMobileDetailOpen(true);
  };

  return (
    <div className="min-h-dvh flex flex-col bg-[#F8F8F6] text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      {/* Desktop Top Navigation Bar (Strict 3-Zone Contract) */}
      <header className="hidden lg:flex items-center justify-between gap-8 h-14 px-6 border-b border-zinc-200 dark:border-zinc-800 bg-white/85 dark:bg-zinc-950/85 backdrop-blur-md sticky top-0 z-30">
        <a
          href="#library"
          onClick={(e) => {
            e.preventDefault();
            setWorkspaceView("library");
          }}
          className="font-display text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-100 whitespace-nowrap shrink-0"
        >
          Cadence
        </a>

        <nav
          aria-label="Primary"
          className="flex items-center gap-7 text-sm font-medium"
        >
          <button
            type="button"
            onClick={() => setWorkspaceView("library")}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
              workspaceView === "library"
                ? "border-zinc-900 text-zinc-900 dark:border-zinc-100 dark:text-zinc-100"
                : "border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            }`}
          >
            Notes
          </button>
          <button
            type="button"
            onClick={() => handleOpenStudio(null)}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
              workspaceView === "studio"
                ? "border-zinc-900 text-zinc-900 dark:border-zinc-100 dark:text-zinc-100"
                : "border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            }`}
          >
            Live Studio
          </button>
          <button
            type="button"
            onClick={() => setWorkspaceView("import")}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
              workspaceView === "import"
                ? "border-zinc-900 text-zinc-900 dark:border-zinc-100 dark:text-zinc-100"
                : "border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            }`}
          >
            Import Audio
          </button>
          <button
            type="button"
            onClick={() => setWorkspaceView("actions")}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
              workspaceView === "actions"
                ? "border-zinc-900 text-zinc-900 dark:border-zinc-100 dark:text-zinc-100"
                : "border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            }`}
          >
            Action Items{openCount > 0 ? ` (${openCount})` : ""}
          </button>
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={() => handleOpenStudio(null)}
            className="h-9 px-4 rounded-lg text-xs font-semibold bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Mic className="w-3.5 h-3.5" />
            <span>Start Listening</span>
          </button>
        </div>
      </header>

      {/* Mobile Compact Top Header (48px) */}
      <header className="lg:hidden flex items-center justify-between h-12 px-4 border-b border-zinc-200 dark:border-zinc-800 bg-white/90 dark:bg-zinc-950/90 backdrop-blur-md sticky top-0 z-30 pt-safe">
        <button
          type="button"
          onClick={() => {
            setWorkspaceView("library");
            setMobileDetailOpen(false);
          }}
          className="font-display text-base font-bold tracking-tight text-zinc-900 dark:text-zinc-100 whitespace-nowrap"
        >
          Cadence
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setWorkspaceView("import")}
            aria-label="Import audio file"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <Upload className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            {theme === "dark" ? (
              <Sun className="w-4 h-4" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
          </button>
        </div>
      </header>

      {/* Main Responsive Workspace */}
      <div className="flex-1 w-full max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-[360px_1fr]">
        {/* Left Sidebar (Always visible on desktop; visible on mobile when in library list mode) */}
        <aside
          className={`${
            workspaceView === "library" && !mobileDetailOpen
              ? "flex"
              : "hidden lg:flex"
          } flex-col border-r border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 lg:h-[calc(100vh-3.5rem)] lg:sticky lg:top-14 pb-20 lg:pb-0`}
        >
          <div className="p-4 space-y-3 border-b border-zinc-200 dark:border-zinc-800">
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search notes, transcripts, tasks…"
                aria-label="Search meeting notes"
                className="w-full h-11 pl-9 pr-9 rounded-xl bg-zinc-100/80 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[32px] min-w-[32px] flex items-center justify-center text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-900 rounded-lg">
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "starred", label: "Starred" },
                    { id: "actions", label: "With Actions" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setLibraryFilter(tab.id)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      libraryFilter === tab.id
                        ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs"
                        : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
                aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
                className="hidden lg:flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
              >
                {theme === "dark" ? (
                  <Sun className="w-4 h-4" />
                ) : (
                  <Moon className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {/* Notes List */}
          <div className="flex-1 overflow-y-auto divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
            {searchResults.length === 0 ? (
              <div className="px-5 py-12 text-center">
                <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                  {searchQuery.trim()
                    ? `No notes matching "${searchQuery}"`
                    : meetings.length === 0
                      ? "No meetings recorded yet"
                      : "No meetings match this filter"}
                </p>
                <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                  {meetings.length === 0
                    ? "Tap Listen below or Start Listening to capture your first meeting."
                    : "Try clearing your search or switching filter tabs."}
                </p>
              </div>
            ) : (
              searchResults.map(({ meeting, snippet, matchedIn }) => {
                const isSelected =
                  workspaceView === "library" && selectedMeetingId === meeting.id;
                const pendingActions = meeting.actionItems.filter(
                  (a) => !a.completed
                ).length;

                return (
                  <button
                    key={meeting.id}
                    type="button"
                    onClick={() => handleSelectMeeting(meeting.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer block ${
                      isSelected
                        ? "bg-zinc-100/90 dark:bg-zinc-900"
                        : "hover:bg-zinc-50 dark:hover:bg-zinc-900/50"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 line-clamp-1">
                        <HighlightText text={meeting.title} query={searchQuery} />
                      </h3>
                      {meeting.starred && (
                        <Star className="w-3.5 h-3.5 text-amber-500 fill-current shrink-0 mt-0.5" />
                      )}
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                      <span>{formatMeetingDate(meeting.createdAt)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {formatDurationHuman(meeting.durationSeconds)}
                      </span>
                      {pendingActions > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {pendingActions} {pendingActions === 1 ? "action" : "actions"}
                          </span>
                        </>
                      )}
                    </div>

                    {(snippet || meeting.summary) && (
                      <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400 line-clamp-2">
                        <HighlightText
                          text={snippet || meeting.summary}
                          query={searchQuery}
                        />
                      </p>
                    )}

                    {matchedIn.length > 0 && (
                      <div className="mt-1.5 text-[11px] font-medium text-blue-600 dark:text-blue-400">
                        Matched in {matchedIn.join(", ")}
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Detail / Studio Workspace */}
        <main
          className={`${
            workspaceView === "library" && !mobileDetailOpen
              ? "hidden lg:block"
              : "block"
          } min-w-0`}
        >
          {workspaceView === "studio" ? (
            <LiveStudio
              appendMeeting={appendTarget}
              onSaveMeeting={handleSaveMeeting}
              onCancel={() => {
                setAppendTarget(null);
                setWorkspaceView("library");
              }}
            />
          ) : workspaceView === "import" ? (
            <ImportAudioView
              onComplete={handleSaveMeeting}
              onCancel={() => setWorkspaceView("library")}
            />
          ) : workspaceView === "actions" ? (
            <ActionsDashboard
              meetings={meetings}
              onToggleAction={handleToggleGlobalAction}
              onOpenMeeting={handleSelectMeeting}
            />
          ) : selectedMeeting ? (
            <NoteDetailView
              meeting={selectedMeeting}
              globalQuery={searchQuery}
              onBack={() => setMobileDetailOpen(false)}
              onUpdate={handleUpdateMeeting}
              onDelete={handleDeleteMeeting}
              onResumeRecording={(m) => handleOpenStudio(m)}
            />
          ) : (
            /* Purposeful First-Run Empty State */
            <div className="max-w-xl mx-auto px-6 py-16 sm:py-24 text-center">
              <div className="w-12 h-12 rounded-2xl bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 flex items-center justify-center mx-auto mb-6">
                <Mic className="w-5 h-5" />
              </div>
              <h1 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 text-balance">
                Capture meetings from your microphone into searchable notes
              </h1>
              <p className="mt-3 text-sm sm:text-base leading-relaxed text-zinc-600 dark:text-zinc-400">
                Cadence listens in real time, transcribes spoken conversation accurately, and organizes every session with a summary, key takeaways, decisions, and action items.
              </p>

              <div className="mt-8 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => handleOpenStudio(null)}
                  className="h-12 px-6 rounded-xl text-sm font-semibold bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Mic className="w-4 h-4" />
                  <span>Start Listening</span>
                </button>
                <button
                  type="button"
                  onClick={() => setWorkspaceView("import")}
                  className="h-12 px-6 rounded-xl text-sm font-medium bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>Import Audio File</span>
                </button>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Mobile Fixed Thumb-Zone Bottom Bar (56px + safe-area) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/92 dark:bg-zinc-950/92 backdrop-blur-md border-t border-zinc-200 dark:border-zinc-800 pb-safe"
      >
        <div className="grid grid-cols-3 h-14 items-center">
          <button
            type="button"
            onClick={() => {
              setWorkspaceView("library");
              setMobileDetailOpen(false);
            }}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
              workspaceView === "library"
                ? "text-zinc-900 dark:text-zinc-100"
                : "text-zinc-500 dark:text-zinc-400"
            }`}
          >
            <FileText className="w-5 h-5" />
            <span>Notes</span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenStudio(null)}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
              workspaceView === "studio"
                ? "text-red-600 dark:text-red-400"
                : "text-blue-600 dark:text-blue-400"
            }`}
          >
            <Mic className="w-5 h-5" />
            <span>Listen</span>
          </button>

          <button
            type="button"
            onClick={() => setWorkspaceView("actions")}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
              workspaceView === "actions"
                ? "text-zinc-900 dark:text-zinc-100"
                : "text-zinc-500 dark:text-zinc-400"
            }`}
          >
            <CheckSquare className="w-5 h-5" />
            <span>Actions{openCount > 0 ? ` (${openCount})` : ""}</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
