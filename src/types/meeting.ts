export interface TranscriptSegment {
  id: string;
  timestampSeconds: number;
  text: string;
  bookmarked?: boolean;
}

export interface ActionItem {
  id: string;
  task: string;
  owner: string;
  dueHint: string;
  completed: boolean;
}

export interface MeetingNote {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  durationSeconds: number;
  language: string;
  starred: boolean;
  summary: string;
  keyPoints: string[];
  decisions: string[];
  actionItems: ActionItem[];
  topics: string[];
  segments: TranscriptSegment[];
  rawTranscript: string;
  status: "completed" | "draft";
}

export interface StructuredNotesPayload {
  title: string;
  summary: string;
  keyPoints: string[];
  decisions: string[];
  actionItems: Array<{
    task: string;
    owner: string;
    dueHint: string;
  }>;
  topics: string[];
}

export type WorkspaceView = "library" | "studio" | "import" | "actions";
export type LibraryFilter = "all" | "starred" | "actions";
export type NoteDetailTab = "notes" | "transcript" | "split";
