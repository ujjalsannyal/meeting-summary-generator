import "dotenv/config";
import express from "express";
import http from "http";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { WebSocketServer, WebSocket } from "ws";
import { GoogleGenAI, LiveServerMessage, Modality, Type } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in environment secrets.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("GEMINI_API_KEY")) {
    return {
      status: 500,
      message: "Gemini API key is not configured. Check Settings > Secrets.",
    };
  }
  if (raw.includes("403") || raw.includes("PERMISSION_DENIED") || raw.includes("API_KEY_INVALID")) {
    return {
      status: 403,
      message: "Gemini API key is invalid or lacks permission. Please verify your key in Settings > Secrets.",
    };
  }
  if (raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message: "Rate limit or quota reached for Gemini API. Please retry shortly.",
    };
  }
  return {
    status: 500,
    message: raw || "Unexpected server error during Gemini request.",
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "35mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  // Pre-recorded audio or chunk fallback transcription via gemini-3.5-transcribe
  app.post("/api/transcribe", async (req, res) => {
    try {
      const { audioBase64, mimeType, languageHint } = req.body as {
        audioBase64?: string;
        mimeType?: string;
        languageHint?: string;
      };

      if (!audioBase64 || !mimeType) {
        res.status(400).json({ error: "audioBase64 and mimeType are required." });
        return;
      }

      const ai = getAiClient();
      const prompt = languageHint
        ? `Transcribe this meeting audio verbatim with natural punctuation and paragraph breaks. Primary language hint: ${languageHint}.`
        : "Transcribe this meeting audio verbatim with natural punctuation and paragraph breaks. Detect the spoken language automatically.";

      const response = await ai.models.generateContent({
        model: "gemini-3.5-transcribe",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: audioBase64,
              },
            },
            { text: prompt },
          ],
        },
      });

      const transcript = (response.text ?? "").trim();
      res.json({ transcript });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Automatic structured meeting notes generation via gemini-4-hydrogen
  app.post("/api/notes/structure", async (req, res) => {
    try {
      const { transcript, durationSeconds, existingTitle } = req.body as {
        transcript?: string;
        durationSeconds?: number;
        existingTitle?: string;
      };

      if (!transcript || !transcript.trim()) {
        res.status(400).json({ error: "Cannot generate notes from an empty transcript." });
        return;
      }

      const ai = getAiClient();
      const durationContext =
        typeof durationSeconds === "number" && durationSeconds > 0
          ? `Meeting duration: ${Math.round(durationSeconds)} seconds.`
          : "";
      const titleContext = existingTitle
        ? `Current draft title (improve if generic): "${existingTitle}".`
        : "";

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: `Analyze the following meeting transcript and produce structured, searchable meeting notes.\n${durationContext}\n${titleContext}\n\nTranscript:\n${transcript}`,
        config: {
          systemInstruction:
            "You are a precise executive note-taker. Extract factual, well-organized meeting notes directly from the transcript without inventing details. Keep the title concise (4-8 words), the summary to 2-3 clear sentences, and list concrete action items, key takeaways, decisions, and 2-4 single- or two-word topic labels.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: {
                type: Type.STRING,
                description: "Concise, descriptive meeting title (4-8 words).",
              },
              summary: {
                type: Type.STRING,
                description: "Clear 2-3 sentence summary of what was discussed and agreed.",
              },
              keyPoints: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "Important points, insights, or updates discussed in the meeting.",
              },
              decisions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "Concrete decisions or agreements reached. Empty array if none.",
              },
              actionItems: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    task: {
                      type: Type.STRING,
                      description: "Clear actionable task statement.",
                    },
                    owner: {
                      type: Type.STRING,
                      description: "Person or role responsible, or 'Unassigned' if unclear.",
                    },
                    dueHint: {
                      type: Type.STRING,
                      description: "Mentioned timeframe or deadline, or '' if none.",
                    },
                  },
                  required: ["task", "owner", "dueHint"],
                },
                description: "Follow-up tasks identified during the meeting.",
              },
              topics: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "2 to 4 short topic keywords for search and filtering.",
              },
            },
            required: ["title", "summary", "keyPoints", "decisions", "actionItems", "topics"],
          },
        },
      });

      const rawJson = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawJson);
      res.json(parsed);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  const server = http.createServer(app);

  // Real-time microphone transcription WebSocket via gemini-3.5-transcribe-live
  const wss = new WebSocketServer({ server, path: "/ws/transcribe" });

  wss.on("connection", (clientWs: WebSocket, req) => {
    const reqUrl = new URL(req.url || "/ws/transcribe", `http://localhost:${PORT}`);
    const lang = (reqUrl.searchParams.get("lang") || "").trim();

    let ai: GoogleGenAI;
    try {
      ai = getAiClient();
    } catch (err) {
      const formatted = formatGeminiError(err);
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ type: "error", message: formatted.message }));
        clientWs.close();
      }
      return;
    }

    let isClosed = false;
    let sessionRef: Awaited<ReturnType<typeof ai.live.connect>> | null = null;

    const sessionPromise = ai.live
      .connect({
        model: "gemini-3.5-transcribe-live",
        config: {
          responseModalities: [Modality.TEXT],
          inputAudioTranscription: {
            languageCodes: lang ? [lang] : [],
          },
        },
        callbacks: {
          onopen: () => {
            if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ type: "ready" }));
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (isClosed || clientWs.readyState !== WebSocket.OPEN) return;
            const content = message.serverContent;
            if (content?.interimInputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  type: "interim",
                  text: content.interimInputTranscription.text,
                })
              );
            }
            if (content?.inputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  type: "transcript",
                  text: content.inputTranscription.text,
                })
              );
            }
          },
          onerror: (err) => {
            if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
              const formatted = formatGeminiError(err);
              clientWs.send(JSON.stringify({ type: "error", message: formatted.message }));
            }
          },
          onclose: () => {
            if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ type: "closed" }));
            }
          },
        },
      })
      .then((session) => {
        sessionRef = session;
        if (isClosed) {
          try {
            session.close();
          } catch {
            // ignore close error on already-closed socket
          }
        }
        return session;
      })
      .catch((err) => {
        if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
          const formatted = formatGeminiError(err);
          clientWs.send(JSON.stringify({ type: "error", message: formatted.message }));
          clientWs.close();
        }
        return null;
      });

    clientWs.on("message", async (rawData) => {
      if (isClosed) return;
      try {
        const payload = JSON.parse(rawData.toString()) as {
          type?: string;
          audio?: string;
        };

        if (payload.type === "stop") {
          const session = await sessionPromise;
          if (session) {
            try {
              session.close();
            } catch {
              // ignore
            }
          }
          return;
        }

        if (payload.audio) {
          const session = await sessionPromise;
          if (session && !isClosed) {
            session.sendRealtimeInput({
              audio: {
                data: payload.audio,
                mimeType: "audio/pcm;rate=16000",
              },
            });
          }
        }
      } catch {
        // Ignore malformed client audio frame
      }
    });

    clientWs.on("close", () => {
      isClosed = true;
      if (sessionRef) {
        try {
          sessionRef.close();
        } catch {
          // ignore
        }
      }
    });
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      const indexPath = path.join(distDir, "index.html");
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send("Build output not found.");
      }
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Cadence server listening on http://localhost:${PORT}`);
  });
}

startServer();
