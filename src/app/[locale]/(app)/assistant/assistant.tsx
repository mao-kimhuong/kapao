"use client";

import { Camera, Mic, Sparkles, Square } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { draftHref } from "@/lib/draft-url";
import { aiConsentAction, aiDraftFromFile, aiDraftFromText } from "../actions";

type Status = { consented: boolean; remaining: number; limit: number; voice: boolean };

/** Shrinks a photo in the browser (long side 1568 px, JPEG) so uploads stay small. */
async function shrinkImage(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1568 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    return blob ? new File([blob], "receipt.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

export function Assistant({ status }: { status: Status }) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);

  type Result = Awaited<ReturnType<typeof aiDraftFromText>>;
  const handle = (result: Result) => {
    if (!result.ok) return setError(t(`errors.${result.error}`));
    router.push(draftHref(result.data));
  };

  const sendFile = (file: File, kind: "receipt" | "voice") =>
    start(async () => {
      setError(null);
      const form = new FormData();
      form.set("kind", kind);
      form.set("file", kind === "receipt" ? await shrinkImage(file) : file);
      handle(await aiDraftFromFile(form));
    });

  async function toggleRecording() {
    if (recording) {
      recorder.current?.stop();
      return;
    }
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        setRecording(false);
        const type = rec.mimeType || "audio/webm";
        const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
        sendFile(new File(chunks, `voice.${ext}`, { type }), "voice");
      };
      recorder.current = rec;
      rec.start();
      setRecording(true);
      // A money note is short; stop after one minute
      setTimeout(() => rec.state === "recording" && rec.stop(), 60_000);
    } catch {
      setError(t("ai.micDenied"));
    }
  }

  if (!status.consented) {
    return (
      <section className="flex flex-col gap-3 rounded-[16px] border border-primary p-4">
        <h2 className="text-lg font-semibold">{t("ai.noticeTitle")}</h2>
        <p>{t("ai.noticeBody")}</p>
        <Link href="/privacy" className="text-sm font-semibold text-primary">
          {t("legal.privacyTitle")}
        </Link>
        <button
          type="button"
          disabled={pending}
          className="btn btn-primary self-start"
          onClick={() =>
            start(async () => {
              await aiConsentAction(true);
              router.refresh();
            })
          }
        >
          {t("ai.agree")}
        </button>
      </section>
    );
  }

  const busy = pending || recording;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">{t("ai.remaining", { remaining: status.remaining, limit: status.limit })}</p>

      <form
        className="flex flex-col gap-2 rounded-[16px] bg-surface p-4"
        action={(form) =>
          start(async () => {
            setError(null);
            handle(await aiDraftFromText(String(form.get("text") ?? "")));
          })
        }
      >
        <label htmlFor="ai-text" className="font-semibold">
          {t("ai.textLabel")}
        </label>
        <textarea
          id="ai-text"
          name="text"
          required
          maxLength={500}
          rows={3}
          placeholder={t("ai.textPlaceholder")}
          className="field h-auto py-2"
        />
        <button type="submit" disabled={busy || status.remaining === 0} className="btn btn-primary self-start">
          <Sparkles size={20} aria-hidden />
          {t("ai.makeDraft")}
        </button>
      </form>

      <div className="grid gap-3 sm:grid-cols-2">
        <section className="flex flex-col gap-2 rounded-[16px] bg-surface p-4">
          <h2 className="font-semibold">{t("ai.photo")}</h2>
          <input
            ref={photoInput}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/*"
            capture="environment"
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) sendFile(file, "receipt");
            }}
          />
          <button
            type="button"
            disabled={busy || status.remaining === 0}
            className="btn btn-outline"
            onClick={() => photoInput.current?.click()}
          >
            <Camera size={20} aria-hidden />
            {t("ai.photoButton")}
          </button>
        </section>

        <section className="flex flex-col gap-2 rounded-[16px] bg-surface p-4">
          <h2 className="font-semibold">{t("ai.voice")}</h2>
          {status.voice ? (
            <button
              type="button"
              disabled={pending || status.remaining === 0}
              aria-pressed={recording}
              className={`btn ${recording ? "btn-danger" : "btn-outline"}`}
              onClick={toggleRecording}
            >
              {recording ? <Square size={20} aria-hidden /> : <Mic size={20} aria-hidden />}
              {recording ? t("ai.stop") : t("ai.record")}
            </button>
          ) : (
            <p className="text-sm text-muted">{t("ai.voiceOff")}</p>
          )}
        </section>
      </div>

      <p role="status" aria-live="polite" className="min-h-6">
        {pending ? t("ai.reading") : null}
      </p>
      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : null}

      <button
        type="button"
        disabled={pending}
        className="self-start text-sm font-semibold text-muted underline-offset-4 hover:underline min-h-12"
        onClick={() =>
          start(async () => {
            await aiConsentAction(false);
            router.refresh();
          })
        }
      >
        {t("ai.withdraw")}
      </button>
    </div>
  );
}
