import { useRef, useState } from "react";
import { Upload, FileAudio, Loader2, AlertCircle } from "lucide-react";
import { MeetingNote, StructuredNotesPayload, TranscriptSegment } from "../types/meeting";
import { generateId } from "../lib/storage";

interface ImportAudioViewProps {
  onComplete: (meeting: MeetingNote) => void;
  onCancel: () => void;
}

const MAX_FILE_BYTES = 24 * 1024 * 1024; // 24 MB

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Could not read selected audio file."));
    reader.readAsDataURL(file);
  });
}

function getAudioDurationSeconds(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = "metadata";
    audio.onloadedmetadata = () => {
      const dur = Number.isFinite(audio.duration) ? Math.round(audio.duration) : 0;
      URL.revokeObjectURL(url);
      resolve(dur);
    };
    audio.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(0);
    };
    audio.src = url;
  });
}

export function ImportAudioView({ onComplete, onCancel }: ImportAudioViewProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [languageHint, setLanguageHint] = useState("");
  const [stage, setStage] = useState<"idle" | "transcribing" | "structuring">("idle");
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = (fileList: FileList | null) => {
    setError(null);
    if (!fileList || fileList.length === 0) return;
    const file = fileList[0];
    if (file.size > MAX_FILE_BYTES) {
      setError("Audio file exceeds 24 MB. Please trim or compress the recording first.");
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
  };

  const handleProcess = async () => {
    if (!selectedFile) return;
    setError(null);
    setStage("transcribing");

    try {
      const [audioBase64, durationSeconds] = await Promise.all([
        fileToBase64(selectedFile),
        getAudioDurationSeconds(selectedFile),
      ]);

      const mimeType = selectedFile.type || "audio/mp3";
      const transcribeRes = await fetch("/api/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audioBase64,
          mimeType,
          languageHint: languageHint || undefined,
        }),
      });

      const transcribeData = (await transcribeRes.json()) as {
        transcript?: string;
        error?: string;
      };

      if (!transcribeRes.ok || !transcribeData.transcript) {
        throw new Error(
          transcribeData.error || "No speech could be transcribed from this audio file."
        );
      }

      const rawTranscript = transcribeData.transcript.trim();
      setStage("structuring");

      const baseName = selectedFile.name.replace(/\.[^/.]+$/, "");
      const structureRes = await fetch("/api/notes/structure", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcript: rawTranscript,
          durationSeconds,
          existingTitle: baseName,
        }),
      });

      const structured = (await structureRes.json()) as StructuredNotesPayload & {
        error?: string;
      };

      if (!structureRes.ok) {
        throw new Error(structured.error || "Failed to structure meeting notes.");
      }

      const paragraphs = rawTranscript
        .split(/\n+/)
        .map((p) => p.trim())
        .filter(Boolean);

      const segments: TranscriptSegment[] = paragraphs.map((text, idx) => ({
        id: generateId(),
        timestampSeconds:
          durationSeconds > 0
            ? Math.round((idx / Math.max(1, paragraphs.length)) * durationSeconds)
            : idx * 20,
        text,
      }));

      const nowIso = new Date().toISOString();
      const meeting: MeetingNote = {
        id: generateId(),
        title: structured.title || baseName || "Imported Meeting Note",
        createdAt: nowIso,
        updatedAt: nowIso,
        durationSeconds,
        language: languageHint || "Auto",
        starred: false,
        summary: structured.summary || "",
        keyPoints: Array.isArray(structured.keyPoints) ? structured.keyPoints : [],
        decisions: Array.isArray(structured.decisions) ? structured.decisions : [],
        actionItems: Array.isArray(structured.actionItems)
          ? structured.actionItems.map((item) => ({
              id: generateId(),
              task: item.task,
              owner: item.owner || "Unassigned",
              dueHint: item.dueHint || "",
              completed: false,
            }))
          : [],
        topics: Array.isArray(structured.topics) ? structured.topics : [],
        segments,
        rawTranscript,
        status: "completed",
      };

      onComplete(meeting);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to process audio file.");
      setStage("idle");
    }
  };

  const isBusy = stage !== "idle";

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-8 py-6 sm:py-10">
      <div className="mb-8">
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
          Import Audio Recording
        </h1>
        <p className="mt-2 text-sm sm:text-base text-zinc-600 dark:text-zinc-400">
          Upload a phone voice memo or meeting audio file to transcribe and turn it into searchable notes.
        </p>
      </div>

      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 sm:p-8 space-y-6">
        <input
          ref={inputRef}
          type="file"
          accept="audio/*,.m4a,.mp3,.wav,.webm,.ogg,.aac"
          className="hidden"
          onChange={(e) => handleFileChange(e.target.files)}
          disabled={isBusy}
        />

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={isBusy}
          className="w-full min-h-[168px] border border-dashed border-zinc-300 dark:border-zinc-700 hover:border-zinc-500 dark:hover:border-zinc-500 rounded-xl p-6 flex flex-col items-center justify-center text-center transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {selectedFile ? (
            <>
              <FileAudio className="w-8 h-8 text-zinc-900 dark:text-zinc-100 mb-3" />
              <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100 break-all">
                {selectedFile.name}
              </span>
              <span className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB · Tap to choose another file
              </span>
            </>
          ) : (
            <>
              <Upload className="w-7 h-7 text-zinc-500 dark:text-zinc-400 mb-3" />
              <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Choose an audio file from your device
              </span>
              <span className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Supports MP3, WAV, M4A, WebM, OGG up to 24 MB
              </span>
            </>
          )}
        </button>

        <div>
          <label
            htmlFor="import-language"
            className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-2"
          >
            Spoken Language (Optional)
          </label>
          <select
            id="import-language"
            value={languageHint}
            onChange={(e) => setLanguageHint(e.target.value)}
            disabled={isBusy}
            className="w-full h-11 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="">Auto-detect language</option>
            <option value="English">English</option>
            <option value="Spanish">Spanish</option>
            <option value="French">French</option>
            <option value="German">German</option>
            <option value="Hindi">Hindi</option>
            <option value="Japanese">Japanese</option>
            <option value="Portuguese">Portuguese</option>
            <option value="Mandarin Chinese">Mandarin Chinese</option>
          </select>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-sm text-red-700 dark:text-red-300"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={isBusy}
            className="h-11 px-5 rounded-lg text-sm font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleProcess}
            disabled={!selectedFile || isBusy}
            className="h-11 px-6 rounded-lg text-sm font-medium bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isBusy && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>
              {stage === "transcribing"
                ? "Transcribing audio…"
                : stage === "structuring"
                  ? "Creating structured notes…"
                  : "Transcribe & Create Notes"}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
