import { api } from "@/lib/api";

const LIVE_URL =
  "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";
const MIC_TYPE = "audio/pcm;rate=16000";
const AGENT_RATE = 24_000;
/** The agent is told to wrap up this long before the limit. */
const WARN_SECONDS = 30;

export type ToolCall = { id: string; name: string; args: Record<string, unknown> };

export interface VoiceCallHandlers {
  onLive: (maxSeconds: number) => void;
  /** Called once, however the call ends. `problem` is set when it wasn't the caller or the time limit. */
  onEnd: (problem?: string) => void;
  onCallerText: (text: string) => void;
  onAgentText: (text: string) => void;
  onAgentTurnEnd: () => void;
  onTool: (call: ToolCall) => Promise<Record<string, unknown>>;
}

interface ServerMessage {
  setupComplete?: object;
  serverContent?: {
    modelTurn?: { parts?: { inlineData?: { data: string } }[] };
    inputTranscription?: { text?: string };
    outputTranscription?: { text?: string };
    interrupted?: boolean;
    turnComplete?: boolean;
  };
  toolCall?: { functionCalls?: { id: string; name: string; args?: Record<string, unknown> }[] };
  toolCallCancellation?: { ids?: string[] };
}

function toBase64(buffer: ArrayBuffer): string {
  let binary = "";
  for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function microphoneProblem(reason: unknown): string {
  const name = reason instanceof DOMException ? reason.name : "";
  if (name === "NotAllowedError") return "The microphone is blocked. Allow it in your browser's address bar, then try again.";
  if (name === "NotFoundError") return "No microphone was found. Connect one, or type your message instead.";
  return "The microphone couldn't start. Close other apps that use it, or type your message instead.";
}

/**
 * One voice call: microphone to Gemini Live and its voice back to the speaker. The browser holds only a
 * single-use token whose instructions are locked by our API, and every tool the agent uses is run by our API.
 */
export class VoiceCall {
  private context: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private socket: WebSocket | null = null;
  private meter: AnalyserNode | null = null;
  private meterData = new Uint8Array(0);
  private playing = new Set<AudioBufferSourceNode>();
  private playUntil = 0;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private cancelled = new Set<string>();
  private live = false;
  private ended = false;

  constructor(private readonly on: VoiceCallHandlers) {}

  /** Must be called from a click, so the browser allows sound. */
  async start(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === "undefined") {
      this.end("Calls need a secure (https) page and an up-to-date browser. You can type your message instead.");
      return;
    }
    const context = new AudioContext();
    this.context = context;
    void context.resume();
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (reason) {
      this.end(microphoneProblem(reason));
      return;
    }
    if (this.ended) return this.release();
    try {
      const [{ token, max_seconds }] = await Promise.all([api.assistantCall(), context.audioWorklet.addModule("/audio/mic-worklet.js")]);
      if (this.ended) return this.release();
      this.connect(token, max_seconds);
    } catch (reason) {
      this.end(reason instanceof Error ? reason.message : "The call couldn't start. Please try again.");
    }
  }

  setMuted(muted: boolean) {
    this.stream?.getAudioTracks().forEach((track) => (track.enabled = !muted));
  }

  /** Tells the agent about something that happened on screen. */
  tell(event: string) {
    if (this.live) this.send({ realtimeInput: { text: `[${event}]` } });
  }

  /** Loudness of whoever is speaking, 0 to 1. */
  level(): number {
    if (!this.meter) return 0;
    this.meter.getByteTimeDomainData(this.meterData);
    let peak = 0;
    for (const value of this.meterData) peak = Math.max(peak, Math.abs(value - 128));
    return Math.min(1, peak / 70);
  }

  end(problem?: string) {
    if (this.ended) return;
    this.ended = true;
    this.live = false;
    this.release();
    this.on.onEnd(problem);
  }

  private release() {
    this.timers.forEach(clearTimeout);
    this.stopPlayback();
    this.stream?.getTracks().forEach((track) => track.stop());
    this.socket?.close();
    if (this.context && this.context.state !== "closed") void this.context.close();
  }

  private send(message: object) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  private connect(token: string, maxSeconds: number) {
    const socket = new WebSocket(`${LIVE_URL}?access_token=${encodeURIComponent(token)}`);
    socket.binaryType = "arraybuffer";
    this.socket = socket;
    this.timers.push(setTimeout(() => !this.live && this.end("The call took too long to connect. Please try again."), 15_000));
    // The real setup is locked inside the token; this only opens the conversation.
    socket.onopen = () => this.send({ setup: {} });
    socket.onclose = () => this.end("The call dropped. Your messages are still here, so you can type or call again.");
    socket.onmessage = (event: MessageEvent<string | ArrayBuffer>) => {
      const text = typeof event.data === "string" ? event.data : new TextDecoder().decode(event.data);
      this.receive(JSON.parse(text) as ServerMessage, maxSeconds);
    };
  }

  private receive(message: ServerMessage, maxSeconds: number) {
    if (this.ended) return;
    if (message.setupComplete) this.begin(maxSeconds);
    const content = message.serverContent;
    // The caller spoke over the agent: drop what it was still going to say.
    if (content?.interrupted) this.stopPlayback();
    if (content?.inputTranscription?.text) this.on.onCallerText(content.inputTranscription.text);
    content?.modelTurn?.parts?.forEach((part) => part.inlineData && this.play(part.inlineData.data));
    if (content?.outputTranscription?.text) this.on.onAgentText(content.outputTranscription.text);
    if (content?.turnComplete || content?.interrupted) this.on.onAgentTurnEnd();
    message.toolCallCancellation?.ids?.forEach((id) => this.cancelled.add(id));
    message.toolCall?.functionCalls?.forEach((call) => void this.runTool({ id: call.id, name: call.name, args: call.args ?? {} }));
  }

  private async runTool(call: ToolCall) {
    let response: Record<string, unknown>;
    try {
      response = await this.on.onTool(call);
    } catch (reason) {
      response = { error: reason instanceof Error ? reason.message : "The clinic system didn't answer. Offer to try again." };
    }
    if (!this.cancelled.has(call.id)) this.send({ toolResponse: { functionResponses: [{ id: call.id, name: call.name, response }] } });
  }

  private begin(maxSeconds: number) {
    const { context, stream } = this;
    if (!context || !stream || this.live) return;
    this.live = true;

    const meter = context.createAnalyser();
    meter.fftSize = 512;
    this.meter = meter;
    this.meterData = new Uint8Array(meter.fftSize);

    const microphone = context.createMediaStreamSource(stream);
    const worklet = new AudioWorkletNode(context, "mic-worklet");
    worklet.port.onmessage = (event: MessageEvent<ArrayBuffer>) =>
      this.send({ realtimeInput: { audio: { data: toBase64(event.data), mimeType: MIC_TYPE } } });
    // The worklet only runs while connected to an output, so it goes through a silent one.
    const silent = context.createGain();
    silent.gain.value = 0;
    microphone.connect(meter);
    microphone.connect(worklet).connect(silent).connect(context.destination);
    stream.getAudioTracks()[0]?.addEventListener("ended", () => this.end("The microphone was disconnected, so the call ended."));

    this.timers.push(
      setTimeout(() => this.tell(`${WARN_SECONDS} seconds are left on this call. Say so briefly and finish what you are doing.`), (maxSeconds - WARN_SECONDS) * 1000),
      setTimeout(() => this.end(), maxSeconds * 1000),
    );
    this.tell("The call is connected. Greet the caller now.");
    this.on.onLive(maxSeconds);
  }

  private play(base64: string) {
    const { context, meter } = this;
    if (!context || !meter) return;
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const samples = new Int16Array(bytes.buffer, 0, bytes.length >> 1);
    if (!samples.length) return;
    const buffer = context.createBuffer(1, samples.length, AGENT_RATE);
    const channel = buffer.getChannelData(0);
    for (let index = 0; index < samples.length; index++) channel[index] = samples[index] / 32768;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(meter);
    source.connect(context.destination);
    source.onended = () => this.playing.delete(source);
    this.playing.add(source);
    // A short lead when starting from silence hides uneven network timing.
    this.playUntil = Math.max(this.playUntil, context.currentTime + (this.playUntil > context.currentTime ? 0 : 0.08));
    source.start(this.playUntil);
    this.playUntil += buffer.duration;
  }

  private stopPlayback() {
    this.playing.forEach((source) => {
      source.onended = null;
      source.stop();
    });
    this.playing.clear();
    this.playUntil = 0;
  }
}
