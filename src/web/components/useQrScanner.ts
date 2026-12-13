import jsQR from "jsqr";
import { type RefObject, useEffect, useState } from "react";

const SAME_CODE_COOLDOWN_MS = 4000;

/** Streams the rear camera into `video` and reports each decoded QR (the same code is throttled). */
export function useQrScanner(video: RefObject<HTMLVideoElement | null>, active: boolean, onCode: (code: string) => void) {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    let stream: MediaStream | undefined;
    let raf = 0;
    let stopped = false;
    let last = { code: "", at: 0 };
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    const tick = () => {
      const v = video.current;
      if (stopped || !v || !ctx) return;
      if (v.readyState === v.HAVE_ENOUGH_DATA && v.videoWidth > 0) {
        canvas.width = v.videoWidth;
        canvas.height = v.videoHeight;
        ctx.drawImage(v, 0, 0);
        const hit = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, {
          inversionAttempts: "dontInvert",
        });
        if (hit?.data && (hit.data !== last.code || Date.now() - last.at > SAME_CODE_COOLDOWN_MS)) {
          last = { code: hit.data, at: Date.now() };
          onCode(hit.data);
        }
      }
      raf = window.setTimeout(tick, 150); // ~7 fps is plenty for a handheld scan and easy on phone batteries
    };

    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: "environment" }, audio: false })
      .then(async (s) => {
        if (stopped)
          return void s.getTracks().forEach((t) => {
            t.stop();
          });
        stream = s;
        const v = video.current;
        if (!v) return;
        v.srcObject = s;
        await v.play();
        tick();
      })
      .catch(() => setError("Camera unavailable. Allow camera access, or enter the ticket code manually."));
    if (!navigator.mediaDevices) setError("This browser can't open the camera. Enter the ticket code manually.");

    return () => {
      stopped = true;
      clearTimeout(raf);
      stream?.getTracks().forEach((t) => {
        t.stop();
      });
    };
  }, [active, video, onCode]);

  return error;
}
