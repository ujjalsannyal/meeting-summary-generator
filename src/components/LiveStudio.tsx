import { useEffect, useRef, useState } from "react";
import {
  Mic,
  Pause,
  Play,
  Square,
  Bookmark,
  Loader2,
  AlertCircle,
  Globe,
} from "lucide-react";
import {
  MeetingNote,
  StructuredNotesPayload,
  TranscriptSegment,
} from "../types/meeting";
import { AudioCaptureController, startMicrophoneCapture } from "../lib/audioCapture";
import { countWords, formatDuration, generateId } from "../lib/storage";
import { WaveformCanvas } from "./WaveformCanvas";

interface LiveStudioProps {
  appendMeeting?: MeetingNote | null;
  onSaveMeeting: (meeting: MeetingNote) => void;
  onCancel: () => void;
}

type StudioState = "idle" | "connecting" | "listening" | "paused" | "summarizing";

const LANGUAGE_OPTIONS = [
  { label: "Auto-detect", value: "" },
  { label: "English", value: "en-US" },
  { label: "Spanish", value: "es-ES" },
  { label: "French", value: "fr-FR" },
  { label: "German", value: "de-DE" },
  { label: "Hindi", value: "hi-IN" },
  { label: "Japanese", value: "ja-JP" },
  { label: "Portuguese", value: "pt-BR" },
  { label: "Mandarin", value: "zh-CN" },
  { label: "Korean", value: "ko-KR" },
];

export function LiveStudio({
  appendMeeting = null,
  onSaveMeeting,
  onCancel,
}: LiveStudioProps) {
  const [studioState, setStudioState] = useState<StudioState>("idle");
  const [draftTitle, setDraftTitle] = useState(
    appendMeeting?.title || "New Meeting"
  );
  const [language, setLanguage] = useState(appendMeeting?.language || "");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [segments, setSegments] = useState<TranscriptSegment[]>(
    appendMeeting?.segments ?? []
  );
  const [interimText, setInterimText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const captureRef = useRef<AudioCaptureController | null>(null);
  const timerRef = useRef<number | null>(null);
  const elapsedRef = useRef<number>(0);
  const baseDurationRef = useRef<number>(appendMeeting?.durationSeconds ?? 0);
  const stateRef = useRef<StudioState>("idle");
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const bookmarkNextRef = useRef<boolean>(false);

  useEffect(() => {
    stateRef.current = studioState;
  }, [studioState]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [segments.length, interimText]);

  const cleanupResources = async () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (captureRef.current) {
      await captureRef.current.stop();
      captureRef.current = null;
    }
    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: "stop" }));
        }
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      void cleanupResources();
    };
  }, []);

  const startTimer = () => {
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    timerRef.current = window.setInterval(() => {
      if (stateRef.current === "listening") {
        elapsedRef.current += 1;
        setElapsedSeconds(elapsedRef.current);
      }
    }, 1000);
  };

  const handleStartListening = async () => {
    setError(null);
    setStudioState("connecting");

    try {
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${protocol}//${window.location.host}/ws/transcribe${
        language ? `?lang=${encodeURIComponent(language)}` : ""
      }`;

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      await new Promise<void>((resolve, reject) => {
        const timeout = window.setTimeout(() => {
          reject(new Error("Connection to transcription service timed out."));
        }, 12000);

        ws.onopen = () => {
          window.clearTimeout(timeout);
          resolve();
        };

        ws.onerror = () => {
          window.clearTimeout(timeout);
          reject(new Error("Could not connect to live transcription stream."));
        };
      });

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            type?: string;
            text?: string;
            message?: string;
          };

          if (msg.type === "error") {
            setError(msg.message || "Transcription stream error.");
            return;
          }

          if (msg.type === "interim" && typeof msg.text === "string") {
            setInterimText(msg.text);
            return;
          }

          if (msg.type === "transcript" && typeof msg.text === "string") {
            const clean = msg.text.trim();
            setInterimText("");
            if (clean) {
              const shouldBookmark = bookmarkNextRef.current;
              bookmarkNextRef.current = false;
              const timestampSeconds = baseDurationRef.current + elapsedRef.current;
              setSegments((prev) => {
                // Append cleanly or merge short trailing fragments if within 4 seconds
                const last = prev[prev.length - 1];
                if (
                  last &&
                  !shouldBookmark &&
                  !last.bookmarked &&
                  timestampSeconds - last.timestampSeconds <= 5 &&
                  last.text.length < 180
                ) {
                  const updated = [...prev];
                  updated[updated.length - 1] = {
                    ...last,
                    text: `${last.text} ${clean}`.trim(),
                  };
                  return updated;
                }
                return [
                  ...prev,
                  {
                    id: generateId(),
                    timestampSeconds,
                    text: clean,
                    bookmarked: shouldBookmark,
                  },
                ];
              });
            }
          }
        } catch {
          // ignore parse errors
        }
      };

      ws.onclose = () => {
        if (stateRef.current === "listening" || stateRef.current === "paused") {
          setInterimText("");
        }
      };

      const capture = await startMicrophoneCapture({
        onPcmChunk: (base64Pcm) => {
          if (ws.readyState === WebSocket.OPEN && stateRef.current === "listening") {
            ws.send(JSON.stringify({ audio: base64Pcm }));
          }
        },
        onError: (err) => {
          setError(err.message);
        },
      });

      captureRef.current = capture;
      setStudioState("listening");
      startTimer();
    } catch (err) {
      await cleanupResources();
      setStudioState("idle");
      const message =
        err instanceof Error
          ? err.message
          : "Unable to access microphone. Please check browser permissions.";
      setError(message);
    }
  };

  const handlePauseResume = () => {
    if (studioState === "listening") {
      captureRef.current?.pause();
      setStudioState("paused");
    } else if (studioState === "paused") {
      captureRef.current?.resume();
      setStudioState("listening");
    }
  };

  const handleMarkMoment = () => {
    if (segments.length > 0 && !interimText.trim()) {
      setSegments((prev) => {
        const next = [...prev];
        const lastIdx = next.length - 1;
        next[lastIdx] = { ...next[lastIdx], bookmarked: !next[lastIdx].bookmarked };
        return next;
      });
    } else {
      bookmarkNextRef.current = true;
    }
  };

  const handleFinishAndSummarize = async () => {
    setError(null);
    await cleanupResources();

    const finalSegments = [...segments];
    const leftover = interimText.trim();
    if (leftover) {
      finalSegments.push({
        id: generateId(),
        timestampSeconds: baseDurationRef.current + elapsedRef.current,
        text: leftover,
        bookmarked: bookmarkNextRef.current,
      });
      setInterimText("");
      setSegments(finalSegments);
    }

    const fullTranscript = finalSegments.map((s) => s.text).join("\n\n").trim();
    const totalDuration = baseDurationRef.current + elapsedRef.current;

    if (!fullTranscript) {
      setStudioState("idle");
      setError("No speech was captured yet. Tap Start Listening and speak into your microphone.");
      return;
    }

    setStudioState("summarizing");

    try {
      const res = await fetch("/api/notes/structure", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcript: fullTranscript,
          durationSeconds: totalDuration,
          existingTitle: draftTitle !== "New Meeting" ? draftTitle : undefined,
        }),
      });

      const data = (await res.json()) as StructuredNotesPayload & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Could not summarize transcript.");
      }

      const nowIso = new Date().toISOString();
      const langLabel =
        LANGUAGE_OPTIONS.find((l) => l.value === language)?.label || "Auto";

      const existingActionItems = appendMeeting?.actionItems ?? [];
      const newActionItems = Array.isArray(data.actionItems)
        ? data.actionItems.map((item) => ({
            id: generateId(),
            task: item.task,
            owner: item.owner || "Unassigned",
            dueHint: item.dueHint || "",
            completed: false,
          }))
        : [];

      const mergedMeeting: MeetingNote = {
        id: appendMeeting?.id || generateId(),
        title:
          draftTitle !== "New Meeting" && draftTitle.trim()
            ? draftTitle.trim()
            : data.title || "Untitled Meeting",
        createdAt: appendMeeting?.createdAt || nowIso,
        updatedAt: nowIso,
        durationSeconds: totalDuration,
        language: langLabel,
        starred: appendMeeting?.starred ?? false,
        summary: data.summary || "",
        keyPoints: Array.isArray(data.keyPoints) ? data.keyPoints : [],
        decisions: Array.isArray(data.decisions) ? data.decisions : [],
        actionItems:
          appendMeeting && existingActionItems.length > 0 && newActionItems.length === 0
            ? existingActionItems
            : newActionItems,
        topics: Array.isArray(data.topics) ? data.topics : [],
        segments: finalSegments,
        rawTranscript: fullTranscript,
        status: "completed",
      };

      onSaveMeeting(mergedMeeting);
    } catch (err) {
      // Save transcript as a draft even if AI summarization fails so user never loses audio notes!
      const nowIso = new Date().toISOString();
      const fallbackMeeting: MeetingNote = {
        id: appendMeeting?.id || generateId(),
        title: draftTitle.trim() || "Meeting Recording",
        createdAt: appendMeeting?.createdAt || nowIso,
        updatedAt: nowIso,
        durationSeconds: totalDuration,
        language: LANGUAGE_OPTIONS.find((l) => l.value === language)?.label || "Auto",
        starred: appendMeeting?.starred ?? false,
        summary:
          appendMeeting?.summary ||
          "Transcript captured. Structured summary can be generated using Regenerate Notes.",
        keyPoints: appendMeeting?.keyPoints ?? [],
        decisions: appendMeeting?.decisions ?? [],
        actionItems: appendMeeting?.actionItems ?? [],
        topics: appendMeeting?.topics ?? [],
        segments: finalSegments,
        rawTranscript: fullTranscript,
        status: "draft",
      };
      onSaveMeeting(fallbackMeeting);
      setError(
        err instanceof Error
          ? `${err.message} Your raw transcript was saved.`
          : "Saved raw transcript."
      );
      setStudioState("idle");
    }
  };

  const fullWordCount =
    countWords(segments.map((s) => s.text).join(" ")) + countWords(interimText);
  const isRecordingSession =
    studioState === "listening" || studioState === "paused" || studioState === "connecting";

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-8 py-5 sm:py-8 flex flex-col min-h-[calc(100dvh-7.5rem)] lg:min-h-[calc(100vh-3.5rem)]">
      {/* Header & Editable Title */}
      <div className="flex flex-col gap-3 pb-5 border-b border-zinc-200 dark:border-zinc-800">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-zinc-500 dark:text-zinc-400">
            {studioState === "listening" ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-red-600 dark:text-red-400">
                <span className="w-2 h-2 rounded-full bg-red-600 dark:bg-red-400 animate-pulse" />
                Listening
              </span>
            ) : studioState === "paused" ? (
              <span className="font-medium text-amber-700 dark:text-amber-400">
                Paused
              </span>
            ) : studioState === "connecting" ? (
              <span className="font-medium text-zinc-700 dark:text-zinc-300">
                Connecting mic…
              </span>
            ) : studioState === "summarizing" ? (
              <span className="font-medium text-blue-600 dark:text-blue-400">
                Structuring notes…
              </span>
            ) : (
              <span>{appendMeeting ? "Resume recording" : "Ready to listen"}</span>
            )}
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {formatDuration(baseDurationRef.current + elapsedSeconds)}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{fullWordCount} words</span>
          </div>

          <div className="flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
            <label htmlFor="studio-lang" className="sr-only">
              Spoken language
            </label>
            <select
              id="studio-lang"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              disabled={isRecordingSession || studioState === "summarizing"}
              className="text-xs font-medium bg-transparent text-zinc-700 dark:text-zinc-300 focus:outline-none cursor-pointer disabled:opacity-60"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option
                  key={opt.value}
                  value={opt.value}
                  className="bg-white dark:bg-zinc-900"
                >
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <input
          type="text"
          value={draftTitle}
          onChange={(e) => setDraftTitle(e.target.value)}
          aria-label="Meeting title"
          placeholder="Meeting title (auto-generated when finished)"
          className="text-xl sm:text-2xl font-display font-semibold tracking-tight bg-transparent text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none"
        />
      </div>

      {/* Live Waveform */}
      <div className="py-4 border-b border-zinc-200 dark:border-zinc-800">
        <WaveformCanvas
          isActive={studioState === "listening" || studioState === "paused"}
          isPaused={studioState === "paused"}
          getFrequencyData={captureRef.current?.getFrequencyData}
        />
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-sm text-red-700 dark:text-red-300"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Live Transcript Stream */}
      <div className="flex-1 py-6 space-y-5 overflow-y-auto">
        {segments.length === 0 && !interimText ? (
          <div className="py-12 text-center max-w-md mx-auto">
            <p className="text-base font-medium text-zinc-800 dark:text-zinc-200">
              {studioState === "listening"
                ? "Listening to your microphone…"
                : "Tap Start Listening to transcribe your meeting"}
            </p>
            <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
              Spoken words appear here in real time. When you finish, Cadence extracts a summary, key takeaways, decisions, and action items automatically.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {segments.map((seg) => (
              <div key={seg.id} className="group flex items-start gap-3 sm:gap-4">
                <span className="mt-1 font-mono text-xs tabular-nums text-zinc-400 dark:text-zinc-500 shrink-0">
                  {formatDuration(seg.timestampSeconds)}
                </span>
                <p
                  className={`flex-1 text-[15px] leading-relaxed ${
                    seg.bookmarked
                      ? "text-zinc-950 dark:text-white font-medium"
                      : "text-zinc-800 dark:text-zinc-200"
                  }`}
                >
                  {seg.bookmarked && (
                    <span className="inline-block mr-2 text-xs font-medium text-blue-600 dark:text-blue-400">
                      [Marked]
                    </span>
                  )}
                  {seg.text}
                </p>
              </div>
            ))}

            {interimText && (
              <div className="flex items-start gap-3 sm:gap-4">
                <span className="mt-1 font-mono text-xs tabular-nums text-red-500 dark:text-red-400 shrink-0">
                  {formatDuration(baseDurationRef.current + elapsedSeconds)}
                </span>
                <p className="flex-1 text-[15px] leading-relaxed italic text-zinc-500 dark:text-zinc-400">
                  {interimText}
                </p>
              </div>
            )}
            <div ref={transcriptEndRef} />
          </div>
        )}
      </div>

      {/* Bottom Ergonomic Thumb-Zone Controls */}
      <div className="sticky bottom-14 lg:bottom-0 pt-4 pb-3 bg-[#F8F8F6]/95 dark:bg-zinc-950/95 backdrop-blur-sm border-t border-zinc-200 dark:border-zinc-800">
        {studioState === "idle" ? (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onCancel}
              className="h-12 px-5 rounded-xl text-sm font-medium text-zinc-700 dark:text-zinc-300 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleStartListening}
              className="flex-1 h-12 px-6 rounded-xl text-sm font-semibold bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 transition-colors flex items-center justify-center gap-2.5 cursor-pointer"
            >
              <Mic className="w-4 h-4" />
              <span>{segments.length > 0 ? "Resume Listening" : "Start Listening"}</span>
            </button>
            {segments.length > 0 && (
              <button
                type="button"
                onClick={handleFinishAndSummarize}
                className="h-12 px-5 rounded-xl text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 transition-colors cursor-pointer whitespace-nowrap"
              >
                Save Notes
              </button>
            )}
          </div>
        ) : studioState === "connecting" ? (
          <button
            type="button"
            disabled
            className="w-full h-12 rounded-xl text-sm font-medium bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 flex items-center justify-center gap-2 opacity-80"
          >
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Connecting microphone…</span>
          </button>
        ) : studioState === "summarizing" ? (
          <button
            type="button"
            disabled
            className="w-full h-12 rounded-xl text-sm font-medium bg-blue-600 text-white flex items-center justify-center gap-2 opacity-90"
          >
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Creating searchable notes & action items…</span>
          </button>
        ) : (
          <div className="flex items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={handlePauseResume}
              className="h-12 min-w-[48px] px-4 sm:px-5 rounded-xl text-sm font-medium bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              {studioState === "listening" ? (
                <>
                  <Pause className="w-4 h-4" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4" />
                  <span>Resume</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleMarkMoment}
              title="Bookmark current moment"
              className="h-12 min-w-[48px] px-4 rounded-xl text-sm font-medium bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Bookmark className="w-4 h-4" />
              <span className="hidden sm:inline">Mark Moment</span>
            </button>

            <button
              type="button"
              onClick={handleFinishAndSummarize}
              className="flex-1 h-12 px-5 rounded-xl text-sm font-semibold bg-red-600 text-white hover:bg-red-700 transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Finish & Summarize</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
