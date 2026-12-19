/**
 * @fileoverview A stand-in for the browser's microphone recording APIs
 * (`navigator.mediaDevices.getUserMedia` and `MediaRecorder`), so recorder
 * UIs can be driven in jsdom. Each `stop()` flushes one data chunk and then
 * fires `onstop`, the way the real recorder does.
 */

export interface FakeTrack {
  stopped: boolean;
  stop(): void;
}

export class FakeMediaRecorder {
  static instances: FakeMediaRecorder[] = [];
  static supported: string[] = ["audio/webm"];
  /** Bytes in the chunk each recording delivers (0 = an empty chunk). */
  static chunkSize = 4;
  static isTypeSupported(type: string): boolean {
    return FakeMediaRecorder.supported.includes(type);
  }

  mimeType: string;
  state: "inactive" | "recording" = "inactive";
  timeslice: number | undefined;
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;

  constructor(
    readonly stream: { getTracks(): FakeTrack[] },
    readonly options?: { mimeType?: string },
  ) {
    this.mimeType = options?.mimeType ?? "";
    FakeMediaRecorder.instances.push(this);
  }

  start(timeslice?: number) {
    this.timeslice = timeslice;
    this.state = "recording";
  }

  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["x".repeat(FakeMediaRecorder.chunkSize)], { type: this.mimeType }) });
    this.onstop?.();
  }
}

export interface MicrophoneFake {
  tracks: FakeTrack[];
  getUserMedia: ReturnType<typeof import("vite-plus/test").vi.fn>;
  restore(): void;
}

/**
 * Installs the fake `MediaRecorder` and a `getUserMedia` that resolves with a
 * stream of one track (or rejects when `denied`). `restore` removes both.
 */
export function installMicrophone(vi: typeof import("vite-plus/test").vi, options: { denied?: boolean } = {}): MicrophoneFake {
  FakeMediaRecorder.instances = [];
  FakeMediaRecorder.supported = ["audio/webm"];
  FakeMediaRecorder.chunkSize = 4;
  const tracks: FakeTrack[] = [];
  const getUserMedia = vi.fn(async () => {
    if (options.denied) throw new DOMException("denied", "NotAllowedError");
    const track: FakeTrack = {
      stopped: false,
      stop() {
        this.stopped = true;
      },
    };
    tracks.push(track);
    return { getTracks: () => [track] };
  });
  const original = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
  (globalThis as { MediaRecorder?: unknown }).MediaRecorder = FakeMediaRecorder;
  return {
    tracks,
    getUserMedia,
    restore() {
      delete (globalThis as { MediaRecorder?: unknown }).MediaRecorder;
      if (original) Object.defineProperty(navigator, "mediaDevices", original);
      else delete (navigator as { mediaDevices?: unknown }).mediaDevices;
    },
  };
}
