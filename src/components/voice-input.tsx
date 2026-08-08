import { Loader2, Mic, Square } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

/** Encodes captured PCM as a complete 16-bit mono WAV file. */
function encodeWav(chunks: Float32Array[], sampleRate: number): Blob {
  const length = chunks.reduce((total, chunk) => total + chunk.length, 0);
  const samples = new Float32Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    samples.set(chunk, offset);
    offset += chunk.length;
  }

  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeString = (position: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(position + i, text.charCodeAt(i));
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, samples.length * 2, true);

  let position = 44;
  for (const sample of samples) {
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(position, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    position += 2;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

type VoiceInputProps = {
  onTranscript: (text: string) => void;
  disabled?: boolean;
};

export function VoiceInput({ onTranscript, disabled }: VoiceInputProps) {
  const [state, setState] = useState<"idle" | "recording" | "working">("idle");
  const stopRef = useRef<(() => Promise<Blob>) | null>(null);

  const start = useCallback(async () => {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      toast.error("Microphone access is needed to record.");
      return;
    }

    const context = new AudioContext();
    const source = context.createMediaStreamSource(stream);
    const processor = context.createScriptProcessor(4096, 1, 1);
    const pcm: Float32Array[] = [];
    processor.onaudioprocess = (event) =>
      pcm.push(new Float32Array(event.inputBuffer.getChannelData(0)));
    source.connect(processor);
    processor.connect(context.destination);

    stopRef.current = async () => {
      stream.getTracks().forEach((track) => track.stop());
      processor.disconnect();
      source.disconnect();
      const blob = encodeWav(pcm, context.sampleRate);
      await context.close();
      return blob;
    };
    setState("recording");
  }, []);

  const stop = useCallback(async () => {
    const finish = stopRef.current;
    stopRef.current = null;
    if (!finish) return;
    setState("working");
    try {
      const blob = await finish();
      if (blob.size < 4096) {
        toast.error("That recording was empty — please try again.");
        return;
      }
      const form = new FormData();
      form.append("audio", blob, "recording.wav");
      const response = await fetch("/api/transcribe", { method: "POST", body: form });
      if (!response.ok || !response.body) {
        toast.error(await response.text().catch(() => "Could not transcribe that recording."));
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let transcript = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          try {
            const event = JSON.parse(payload) as { type?: string; delta?: string; text?: string };
            if (event.type === "transcript.text.delta" && event.delta) transcript += event.delta;
            if (event.type === "transcript.text.done" && event.text) transcript = event.text;
          } catch {
            // ignore keep-alive lines
          }
        }
      }

      if (transcript.trim()) onTranscript(transcript.trim());
      else toast.error("Nothing was picked up — try again.");
    } catch {
      toast.error("Could not transcribe that recording.");
    } finally {
      setState("idle");
    }
  }, [onTranscript]);

  return (
    <Button
      type="button"
      variant={state === "recording" ? "destructive" : "ghost"}
      size="icon-sm"
      disabled={disabled || state === "working"}
      aria-label={state === "recording" ? "Stop recording" : "Ask by voice"}
      onClick={() => void (state === "recording" ? stop() : start())}
    >
      {state === "working" ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : state === "recording" ? (
        <Square className="h-4 w-4" />
      ) : (
        <Mic className="h-4 w-4" />
      )}
    </Button>
  );
}