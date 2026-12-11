// Lecture d'un code QR par la caméra de la vue web (#137) : getUserMedia + décodage jsQR sur le téléphone, sans
// plugin natif. Aucune image n'est envoyée ni conservée. Repli : saisie manuelle du code.
import jsQR from 'jsqr';

export type CameraError = 'denied' | 'unavailable';

/** Démarre la caméra arrière dans `video` et appelle `onText` au premier code lu ; renvoie une fonction d'arrêt. */
export function startQrScan(
  video: HTMLVideoElement,
  onText: (text: string) => void,
  onError: (e: CameraError) => void,
): () => void {
  let stopped = false;
  let stream: MediaStream | null = null;
  let frame = 0;
  const canvas = document.createElement('canvas');
  const stop = () => {
    stopped = true;
    cancelAnimationFrame(frame);
    stream?.getTracks().forEach((track) => track.stop());
  };
  if (!navigator.mediaDevices?.getUserMedia) {
    onError('unavailable');
    return stop;
  }
  navigator.mediaDevices
    .getUserMedia({ video: { facingMode: 'environment' }, audio: false })
    .then((s) => {
      if (stopped) return s.getTracks().forEach((track) => track.stop());
      stream = s;
      video.srcObject = s;
      void video.play();
      const tick = () => {
        if (stopped) return;
        if (video.readyState >= video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const found = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
            if (found?.data) {
              stop();
              onText(found.data);
              return;
            }
          }
        }
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    })
    .catch((e: { name?: string }) => onError(e?.name === 'NotAllowedError' ? 'denied' : 'unavailable'));
  return stop;
}
