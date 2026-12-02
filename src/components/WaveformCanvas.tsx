import { useEffect, useRef } from "react";

interface WaveformCanvasProps {
  isActive: boolean;
  isPaused: boolean;
  getFrequencyData?: (target: Uint8Array<ArrayBuffer>) => void;
}

export function WaveformCanvas({
  isActive,
  isPaused,
  getFrequencyData,
}: WaveformCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    const buffer = new Uint8Array(new ArrayBuffer(64));

    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;

      if (width > 0 && height > 0) {
        if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
          canvas.width = Math.floor(width * dpr);
          canvas.height = Math.floor(height * dpr);
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);

        if (isActive && !isPaused && getFrequencyData) {
          getFrequencyData(buffer);
        } else {
          buffer.fill(0);
        }

        const isDark = document.documentElement.classList.contains("dark");
        const barCount = Math.max(24, Math.min(48, Math.floor(width / 10)));
        const gap = 4;
        const barWidth = Math.max(2, (width - gap * (barCount - 1)) / barCount);
        const midY = height / 2;

        for (let i = 0; i < barCount; i++) {
          const binIndex = Math.floor((i / barCount) * 36);
          const raw = buffer[binIndex] ?? 0;
          const normalized = raw / 255;
          const minBar = 4;
          const maxBar = height - 8;
          const barHeight =
            isActive && !isPaused
              ? minBar + Math.pow(normalized, 0.85) * (maxBar - minBar)
              : minBar;

          const x = i * (barWidth + gap);
          const y = midY - barHeight / 2;

          if (isActive && !isPaused && normalized > 0.12) {
            ctx.fillStyle = isDark ? "#EF4444" : "#DC2626";
          } else if (isActive && isPaused) {
            ctx.fillStyle = isDark ? "#52525B" : "#A1A1AA";
          } else {
            ctx.fillStyle = isDark ? "#3F3F46" : "#D4D4D8";
          }

          const radius = Math.min(barWidth / 2, 2.5);
          ctx.beginPath();
          ctx.roundRect(x, y, barWidth, barHeight, radius);
          ctx.fill();
        }
      }

      if (isActive && !isPaused && !prefersReducedMotion) {
        rafId = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isActive, isPaused, getFrequencyData]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="w-full h-14 block"
    />
  );
}
