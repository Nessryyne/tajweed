import { useState, useRef, useCallback, useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import { OpenQuranView } from "open-quran-view/view";
(window as any).__OPEN_QURAN_VIEW_ASSETS_PATH__ = "/data/";
import type { MushafLayout } from "open-quran-view/view/react";
import "./App.css";



interface TajweedError {
  ayah_index: number;
  error_type: string;
}

const WS_URL = " wss://kaylie-primulaceous-joselyn.ngrok-free.dev/stream"; // ← paste wss://xxxx.trycloudflare.com/stream here

const MUSHAF_OPTIONS: { value: MushafLayout; label: string }[] = [
  { value: "hafs-v2", label: "Hafs (QCF V2)" },
  { value: "hafs-v4", label: "Hafs (QCF V4 with tajweed)" },
  { value: "hafs-unicode", label: "Hafs Unicode" },
];

const HEADER_H = 52;
const NAV_H = 72;
const RECORD_H = 48;

const ERROR_WORDS: Record<string, { surah: number; ayah: number; word: number }[]> = {
  haa_confusion: [
    { surah: 1, ayah: 1, word: 3 },
    { surah: 1, ayah: 1, word: 4 },
  ],
  saad_seen_confusion: [
    { surah: 1, ayah: 6, word: 2 },
  ],
};

function wordAudioUrl(surah: number, ayah: number, word: number): string {
  const s = String(surah).padStart(3, "0");
  const a = String(ayah).padStart(3, "0");
  const w = String(word).padStart(3, "0");
  return `https://audio.qurancdn.com/wbw/${s}_${a}_${w}.mp3`;
}

async function playSequentially(urls: string[]): Promise<void> {
  for (const url of urls) {
    await new Promise<void>((resolve) => {
      const audio = new Audio(url);
      audio.onended = () => resolve();
      audio.onerror = () => resolve();
      audio.play().catch(() => resolve());
    });
  }
}

export default function App() {
  const navigate = useNavigate();
  const [size, setSize] = useState({
    width: window.innerWidth,
    height: window.innerHeight,
  });

  useEffect(() => {
    const handleResize = () =>
      setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const [page, setPage] = useState(1);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [mushafLayout, setMushafLayout] = useState("hafs-v2");

  const [isRecording, setIsRecording] = useState(false);
  const [errors, setErrors] = useState<TajweedError[]>([]);
  const [hasResult, setHasResult] = useState(false);
  const [status, setStatus] = useState<"idle" | "connecting" | "recording" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [isPlaying, setIsPlaying] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const playedTypesRef = useRef<Set<string>>(new Set());
  const isPlayingRef = useRef(false);

  useEffect(() => () => stopRecording(), []);

  const handlePageChange = useCallback((newPage: number) => setPage(newPage), []);
  const handleWordClick = useCallback((word: unknown) => console.log("Word:", word), []);
  const handleLoad = useCallback((layout: unknown) => console.log("Loaded:", layout), []);

  const playTypes = useCallback(async (types: string[]) => {
    if (isPlayingRef.current || types.length === 0) return;
    isPlayingRef.current = true;
    setIsPlaying(true);

    const urls: string[] = [];
    types.forEach((type) => {
      (ERROR_WORDS[type] ?? []).forEach((w) =>
        urls.push(wordAudioUrl(w.surah, w.ayah, w.word))
      );
    });

    if (urls.length > 0) await playSequentially(urls);

    isPlayingRef.current = false;
    setIsPlaying(false);
  }, []);

  const startRecording = async () => {
    setErrorMsg("");
    setErrors([]);
    setHasResult(false);
    setStatus("connecting");
    playedTypesRef.current = new Set();
    isPlayingRef.current = false;

    try {
      if (typeof window === "undefined" || !window.navigator) {
        throw new Error("Browser environment not detected");
      }

      // Request microphone first, before WebSocket
      const stream = await window.navigator.mediaDevices.getUserMedia({
        audio: true,
      });
      streamRef.current = stream;

      // Then establish WebSocket connection
      const ws = new WebSocket(WS_URL);
      ws.binaryType = "arraybuffer";
      wsRef.current = ws;

      ws.onopen = () => setStatus("recording");

      ws.onmessage = (e) => {
        try {
          const data = JSON.parse(e.data as string) as { errors: TajweedError[] };
          if (!Array.isArray(data.errors)) return;

          setErrors(data.errors);
          setHasResult(true);

          if (data.errors.length === 0) return;

          const newTypes: string[] = [];
          for (const err of data.errors) {
            if (!playedTypesRef.current.has(err.error_type)) {
              playedTypesRef.current.add(err.error_type);
              newTypes.push(err.error_type);
            }
          }
          if (newTypes.length > 0) playTypes(newTypes);
        } catch (err) {
          console.error("Parse error:", err);
        }
      };

      ws.onerror = () => {
        setStatus("error");
        setErrorMsg("Cannot connect. Check WS_URL.");
      };

      ws.onclose = () => {
        if (isRecording) setStatus("idle");
      };

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : "audio/webm";
      const recorder = new MediaRecorder(stream, { mimeType });
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0 && ws.readyState === WebSocket.OPEN) ws.send(e.data);
      };
      recorder.start(2000);
      mediaRecorderRef.current = recorder;
      setIsRecording(true);
    } catch (err) {
      const error = err as Error;
      console.error("Microphone error:", error.name, error.message);
      
      if (error.name === "NotAllowedError") {
        setErrorMsg("Permission denied. Check browser settings.");
      } else if (error.name === "NotFoundError") {
        setErrorMsg("No microphone found.");
      } else if (error.name === "NotSupportedError") {
        setErrorMsg("Microphone not supported on this device.");
      } else {
        setErrorMsg(`Microphone error: ${error.message || "Unknown error"}`);
      }
      setStatus("error");
    }
  };

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setIsRecording(false);
    setStatus("idle");
  }, []);

  const feedbackText = () => {
    if (!hasResult && !isRecording) return "";
    if (!hasResult || (isRecording && errors.length === 0)) return "🎙 جارٍ الاستماع...";
    if (errors.length === 0) return "✅ ممتاز! التلاوة صحيحة";
    const msgs = [
      ...new Set(
        errors.map((e) => {
          if (e.error_type === "haa_confusion") return "قلتَ ه بدل ح";
          if (e.error_type === "saad_seen_confusion") return "قلتَ س بدل ص في الصراط";
          return "خطأ في النطق";
        })
      ),
    ];
    return "❌ " + msgs.join(" · ");
  };

  const hasError = errors.length > 0;

  return (
    <div
      style={{
        height: "100dvh",
        width: "100vw",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        background: "var(--background)",
        transition: "background 0.3s",
      }}
    >
      {/* ── Header ── */}
      <div
        style={{
          height: HEADER_H,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 16px",
          flexShrink: 0,
          borderBottom: `1px solid var(--border)`,
          background: "var(--card)",
        }}
      >
        <select
          value={mushafLayout}
          onChange={(e) => setMushafLayout(e.target.value as MushafLayout)}
          style={{
            padding: "6px 10px",
            borderRadius: "8px",
            border: `1px solid var(--border)`,
            background: "var(--card)",
            color: "var(--card-foreground)",
            fontSize: "13px",
            cursor: "pointer",
            maxWidth: "180px",
          }}
        >
          {MUSHAF_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>

        <button
          onClick={() => setTheme((p) => (p === "light" ? "dark" : "light"))}
          style={{
            width: 40,
            height: 40,
            borderRadius: "50%",
            border: "none",
            background: "var(--secondary)",
            color: "var(--secondary-foreground)",
            fontSize: "20px",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {theme === "dark" ? "☀️" : "🌙"}
        </button>
      </div>

      {/* ── Quran viewer ── */}
      <div style={{ flex: 1, overflow: "hidden", textAlign: "center" }}>
        <OpenQuranView
          page={page}
          width={size.width}
          height={size.height - HEADER_H - NAV_H - RECORD_H}
          theme={theme}
          mushafLayout={mushafLayout}
          onWordClick={handleWordClick}
          onLoad={handleLoad}
        />
      </div>

      {/* ── Record bar ── */}
      <div
        style={{
          height: RECORD_H,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 12,
          flexShrink: 0,
          background: "var(--card)",
          borderTop: `1px solid var(--border)`,
          padding: "0 16px",
        }}
      >
        <button
          onClick={isRecording ? stopRecording : startRecording}
          disabled={status === "connecting"}
          style={{
            padding: "6px 20px",
            borderRadius: "10px",
            border: "none",
            background:
              status === "connecting"
                ? "var(--muted)"
                : "var(--accent)",
            color: status === "connecting" ? "var(--muted-foreground)" : "var(--accent-foreground)",
            fontSize: "13px",
            fontWeight: "600",
            cursor: status === "connecting" ? "not-allowed" : "pointer",
            transition: "background 0.2s",
            flexShrink: 0,
          }}
        >
          {status === "connecting"
            ? "جارٍ الاتصال..."
            : isRecording
              ? "⏹ Stop"
              : "🎙 Record"}
        </button>

        {hasResult && hasError && !isRecording && (
          <button
            onClick={() => {
              const types = [...new Set(errors.map((e) => e.error_type))];
              playedTypesRef.current = new Set(types);
              playTypes(types);
            }}
            disabled={isPlaying}
            style={{
              padding: "6px 14px",
              borderRadius: "10px",
              border: "none",
              background: isPlaying
                ? "var(--muted)"
                : "var(--accent)",
              color: isPlaying ? "var(--muted-foreground)" : "var(--accent-foreground)",
              fontSize: "13px",
              fontWeight: "600",
              cursor: isPlaying ? "not-allowed" : "pointer",
              flexShrink: 0,
            }}
          >
            {isPlaying ? "🔊..." : "🔊 النطق الصحيح"}
          </button>
        )}

        {(feedbackText() || errorMsg) && (
          <span
            style={{
              fontSize: 12,
              color: errorMsg ? "var(--destructive)" : hasError ? "var(--destructive)" : "var(--accent)",
              direction: "rtl",
              flex: 1,
              textAlign: "center",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {errorMsg || feedbackText()}
          </span>
        )}
      </div>

      {/* ── Bottom navigation ── */}
      <div
        style={{
          height: NAV_H,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "0 20px 8px",
          flexShrink: 0,
          background: "var(--card)",
          borderTop: `1px solid var(--border)`,
        }}
      >
        <span
          style={{
            color: "var(--muted-foreground)",
            fontSize: "14px",
            fontWeight: "500",
          }}
        >
          {page} / 604
        </span>
      </div>

      <button
        onClick={() => navigate({ to: '/home' })}
        style={{
          position: 'absolute',
          bottom: 20,
          right: 20,
          padding: '10px 20px',
          borderRadius: '12px',
          border: 'none',
          background: 'var(--accent)',
          color: 'var(--accent-foreground)',
          fontSize: '15px',
          fontWeight: '600',
          cursor: 'pointer',
        }}
      >
        Next
      </button>
    </div>
  );
}