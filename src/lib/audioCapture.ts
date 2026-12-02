export interface AudioCaptureController {
  pause: () => void;
  resume: () => void;
  stop: () => Promise<void>;
  getFrequencyData: (target: Uint8Array<ArrayBuffer>) => void;
}

interface StartCaptureOptions {
  onPcmChunk: (base64Pcm16k: string) => void;
  onError?: (err: Error) => void;
}

function downsampleTo16k(input: Float32Array, inputSampleRate: number): Float32Array {
  if (inputSampleRate === 16000) return input;
  const ratio = inputSampleRate / 16000;
  const outputLength = Math.max(1, Math.round(input.length / ratio));
  const output = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i++) {
    const srcIndex = i * ratio;
    const low = Math.floor(srcIndex);
    const high = Math.min(low + 1, input.length - 1);
    const frac = srcIndex - low;
    output[i] = input[low] * (1 - frac) + input[high] * frac;
  }
  return output;
}

function floatTo16BitPcmBase64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export async function startMicrophoneCapture(
  options: StartCaptureOptions
): Promise<AudioCaptureController> {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error("Microphone access is not supported in this browser.");
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
    },
  });

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

  let audioCtx: AudioContext;
  try {
    audioCtx = new AudioCtx({ sampleRate: 16000 });
  } catch {
    audioCtx = new AudioCtx();
  }

  if (audioCtx.state === "suspended") {
    await audioCtx.resume();
  }

  const source = audioCtx.createMediaStreamSource(stream);
  const analyser = audioCtx.createAnalyser();
  analyser.fftSize = 128;
  analyser.smoothingTimeConstant = 0.78;

  const processor = audioCtx.createScriptProcessor(4096, 1, 1);
  // Silent gain node so ScriptProcessor runs reliably across iOS/Android without audio feedback
  const silentGain = audioCtx.createGain();
  silentGain.gain.value = 0;

  source.connect(analyser);
  source.connect(processor);
  processor.connect(silentGain);
  silentGain.connect(audioCtx.destination);

  let isPaused = false;
  let isStopped = false;

  processor.onaudioprocess = (event) => {
    if (isPaused || isStopped) return;
    try {
      const channelData = event.inputBuffer.getChannelData(0);
      const resampled = downsampleTo16k(channelData, audioCtx.sampleRate);
      const base64 = floatTo16BitPcmBase64(resampled);
      options.onPcmChunk(base64);
    } catch (err) {
      if (options.onError) {
        options.onError(err instanceof Error ? err : new Error("Audio processing error"));
      }
    }
  };

  let wakeLock: WakeLockSentinel | null = null;
  if ("wakeLock" in navigator && navigator.wakeLock) {
    try {
      wakeLock = await navigator.wakeLock.request("screen");
    } catch {
      // Wake lock optional on unsupported mobile browsers
    }
  }

  return {
    pause: () => {
      isPaused = true;
    },
    resume: () => {
      isPaused = false;
      if (audioCtx.state === "suspended") {
        void audioCtx.resume();
      }
    },
    getFrequencyData: (target: Uint8Array<ArrayBuffer>) => {
      if (isPaused || isStopped) {
        target.fill(0);
        return;
      }
      analyser.getByteFrequencyData(target);
    },
    stop: async () => {
      if (isStopped) return;
      isStopped = true;
      try {
        processor.disconnect();
        source.disconnect();
        analyser.disconnect();
        silentGain.disconnect();
      } catch {
        // ignore disconnect errors
      }
      stream.getTracks().forEach((track) => track.stop());
      if (wakeLock) {
        try {
          await wakeLock.release();
        } catch {
          // ignore
        }
      }
      if (audioCtx.state !== "closed") {
        try {
          await audioCtx.close();
        } catch {
          // ignore
        }
      }
    },
  };
}
