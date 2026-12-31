import { Download, Loader2, Mic, Pause, Play, Settings, Square, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ActionSelector } from "../components/ActionSelector";
import { ChunkProgress } from "../components/ChunkProgress";
import { LanguageSelector } from "../components/LanguageSelector";
import { LevelMeter } from "../components/LevelMeter";
import { Toast } from "../components/Toast";
import { ToneSelector } from "../components/ToneSelector";
import { Button } from "../components/ui/Button";
import { Callout } from "../components/ui/Callout";
import { EmptyState } from "../components/ui/EmptyState";
import { Keys } from "../components/ui/Keys";
import { SelectorCell, selectorTriggerCls } from "../components/ui/Selector";
import { useDownloadingModelId } from "../hooks/useLocalSttModels";
import { useRecording } from "../hooks/useRecording";
import type { STTEngineLabel } from "../hooks/useRecording";
import { ENGINE_NAMES } from "../lib/engines";
import { formatMegabytes, formatShortDuration } from "../lib/formatters";
import {
  AUTO,
  type STTProblem,
  findPacks,
  getLanguageLabel,
  getLanguageStatus,
} from "../lib/languages";
import { cn } from "../lib/utils";
import type { LocalModel } from "../services/localSttService";
import { isInTauri } from "../services/sttService";
import { useRecordingStore } from "../stores/recordingStore";
import { useSettingsModalStore } from "../stores/settingsModalStore";
import { useSettingsStore } from "../stores/settingsStore";
import { useTranscriptStore } from "../stores/transcriptStore";

// ─── What the screen is doing ───

type Phase = "ready" | "blocked" | "failed" | "recording" | "paused" | "transcribing";

const PHASE_LABEL: Record<Phase, string> = {
  ready: "Ready",
  blocked: "Not set up",
  failed: "Not recording",
  recording: "Recording",
  paused: "Paused",
  transcribing: "Transcribing",
};

const PHASE_BORDER: Partial<Record<Phase, string>> = {
  recording: "border-danger-line",
  paused: "border-warning-line",
};

function PhaseMark({ phase }: Readonly<{ phase: Phase }>) {
  if (phase === "paused") {
    return <Pause size={14} fill="currentColor" strokeWidth={0} className="text-warning-ink" />;
  }
  if (phase === "transcribing") return <Loader2 size={14} className="animate-spin text-ink-3" />;
  return (
    <span
      className={cn(
        "size-2.5 rounded-full",
        phase === "recording" ? "bg-danger dark:bg-danger-ink" : "border-2 border-ink-3"
      )}
    />
  );
}

/** Browser speech recognition has limits worth knowing before pressing record. */
function engineHint(engine: STTEngineLabel, language: string): string | null {
  if (engine !== "device" && engine !== "ollama-device") return null;
  const hints: string[] = [];
  if (engine === "ollama-device") {
    hints.push(
      "Ollama doesn't support audio transcription, so browser speech recognition is used instead."
    );
  }
  if (language === AUTO) {
    hints.push(
      "Browser speech recognition treats Auto-detect as English. Choose your language for best accuracy."
    );
  } else if (getLanguageStatus(language, "device", [], undefined).kind === "unreliable") {
    hints.push(
      `${getLanguageLabel(language)} works best with AI transcription (Groq or OpenAI). Browser speech recognition may be inaccurate.`
    );
  }
  return hints.length > 0 ? hints.join(" ") : null;
}

/** Says what to do before the first recording and opens the place to do it. */
function SetupState({
  problem,
  language,
  models,
  onOpenSettings,
}: Readonly<{
  problem: STTProblem;
  language: string;
  models: LocalModel[] | undefined;
  onOpenSettings: () => void;
}>) {
  const languages = useSettingsStore((s) => s.languages);
  const downloadingId = useDownloadingModelId();
  const choices = problem.needsDownload ? findPacks(models ?? [], language, languages) : [];
  const downloading = choices.find((model) => model.id === downloadingId);

  if (downloading) {
    return (
      <EmptyState
        title="Downloading a model"
        action={<Button onClick={onOpenSettings}>Show progress</Button>}
      >
        {downloading.label} ({formatMegabytes(downloading.sizeBytes)}). You can record as soon as
        it&apos;s done.
      </EmptyState>
    );
  }
  return (
    <EmptyState
      title={problem.title}
      action={
        <Button variant={problem.needsDownload ? "primary" : "secondary"} onClick={onOpenSettings}>
          {problem.needsDownload ? <Download size={14} /> : <Settings size={14} />}
          {problem.needsDownload ? "Choose a model" : "Open Settings"}
        </Button>
      }
    >
      {problem.message}
      {choices.map((model) => (
        <p key={model.id} className="mt-1 text-label text-ink-3">
          {model.label} · {formatMegabytes(model.sizeBytes)}
        </p>
      ))}
    </EmptyState>
  );
}

function getSetupLabel(problem: STTProblem): string {
  if (problem.needsDownload) return "Download a model to record";
  if (problem.needsLanguage) return "Choose a language to record";
  return "Set up transcription to record";
}

// ─── Page ───

export function RecordingPage() {
  const { isRecording, duration, language, setLanguage, setToneMode } = useRecordingStore();
  const defaultLanguage = useSettingsStore((s) => s.defaultLanguage);
  const defaultToneMode = useSettingsStore((s) => s.defaultToneMode);
  const dictationShortcut = useSettingsStore((s) => s.dictationShortcut);
  const setSettingsOpen = useSettingsModalStore((s) => s.setOpen);

  // Apply defaults from settings on first mount
  const defaultsApplied = useRef(false);
  useEffect(() => {
    if (defaultsApplied.current) return;
    defaultsApplied.current = true;
    setLanguage(defaultLanguage);
    setToneMode(defaultToneMode);
  }, [defaultLanguage, defaultToneMode, setLanguage, setToneMode]);

  const { interimText, sessions, currentId } = useTranscriptStore();
  const {
    toggleRecording,
    cancelRecording,
    pauseRecording,
    resumeRecording,
    error,
    chunkStatuses,
    subscribeToLevel,
    sttEngine,
    setupProblem,
    localModels,
    isPaused,
  } = useRecording();

  const [cancelToast, setCancelToast] = useState(false);

  function handleCancel() {
    cancelRecording();
    setCancelToast(true);
    setTimeout(() => setCancelToast(false), 2000);
  }

  const openTranscriptionSettings = () => setSettingsOpen(true, "transcription");

  const openProblemSettings = () => setSettingsOpen(true, setupProblem?.section);

  const scrollRef = useRef<HTMLDivElement>(null);
  const rawText = sessions.find((s) => s.id === currentId)?.rawText ?? "";

  // Auto-scroll transcript area as text grows
  // biome-ignore lint/correctness/useExhaustiveDependencies: the texts are what grows
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [rawText, interimText]);

  let phase: Phase = "ready";
  if (isRecording) phase = isPaused ? "paused" : "recording";
  else if (chunkStatuses.some((c) => c.status === "pending")) phase = "transcribing";
  else if (error) phase = "failed";
  else if (setupProblem) phase = "blocked";

  const isBrowserSpeech = sttEngine === "device" || sttEngine === "ollama-device";
  const engineName = ENGINE_NAMES[sttEngine];
  const hint = engineHint(sttEngine, language);
  const hasText = rawText !== "" || interimText !== "";
  const showsDuration = isRecording || phase === "transcribing" || hasText;

  let button = {
    label: "Start recording",
    icon: <Mic size={24} />,
    cls: "bg-accent hover:bg-accent-hover active:bg-accent-active",
    onClick: toggleRecording,
  };
  if (isRecording) {
    button = {
      label: "Stop and transcribe",
      icon: <Square size={18} fill="currentColor" />,
      cls: "bg-danger hover:bg-danger-hover active:bg-danger-active",
      onClick: toggleRecording,
    };
  } else if (phase === "transcribing") {
    button = {
      ...button,
      label: "Finishing transcript",
      icon: <Loader2 size={22} className="animate-spin" />,
    };
  } else if (setupProblem) {
    // Recording can't start yet, so lead to where that is fixed
    button = {
      ...button,
      label: getSetupLabel(setupProblem),
      onClick: openProblemSettings,
    };
  }

  let emptyStage: ReactNode;
  if (isRecording) {
    emptyStage = (
      <EmptyState title={isPaused ? "Recording is paused" : "Start speaking"}>
        {isPaused
          ? "Resume to keep going or stop to transcribe what you have."
          : isBrowserSpeech
            ? "Your words appear here as you talk."
            : "Text appears here each time you pause."}
      </EmptyState>
    );
  } else if (phase === "transcribing") {
    emptyStage = (
      <EmptyState title="Transcribing your recording">The transcript opens next.</EmptyState>
    );
  } else if (setupProblem) {
    emptyStage = (
      <SetupState
        problem={setupProblem}
        language={language}
        models={localModels}
        onOpenSettings={openProblemSettings}
      />
    );
  } else {
    emptyStage = (
      <EmptyState title="Record and get clean text">
        Your transcript appears here while you speak.
        {isInTauri() && dictationShortcut && (
          <p className="mt-2.5">
            Press <Keys shortcut={dictationShortcut} /> to dictate into any app.
          </p>
        )}
      </EmptyState>
    );
  }

  return (
    <div className="mx-auto flex h-full max-w-[688px] flex-col gap-3 px-6 pt-2 pb-5">
      {/* What the recording will use */}
      <div className="grid shrink-0 grid-cols-4 divide-x divide-line overflow-hidden rounded-card border border-line bg-panel">
        <button
          type="button"
          onClick={openTranscriptionSettings}
          aria-label={`Engine: ${engineName}. Change in Settings`}
          className={selectorTriggerCls.cell}
        >
          <SelectorCell label="Engine" value={engineName} icon={<Settings size={13} />} />
        </button>
        <LanguageSelector />
        <ToneSelector />
        <ActionSelector />
      </div>

      {/* Live transcript */}
      <section
        aria-label="Transcript"
        className={cn(
          "flex min-h-0 flex-1 flex-col rounded-card border border-line-strong bg-field shadow-control transition-colors",
          PHASE_BORDER[phase]
        )}
      >
        <div className="flex h-11 shrink-0 items-center gap-3 px-4">
          <output className="mr-auto flex items-center gap-2 text-body font-semibold text-ink">
            <span aria-hidden="true" className="flex size-4 items-center justify-center">
              <PhaseMark phase={phase} />
            </span>
            {phase === "ready" && hasText ? "Last recording" : PHASE_LABEL[phase]}
          </output>
          {/* Browser speech recognition owns the microphone and reports no level */}
          {isRecording && !isBrowserSpeech && (
            <LevelMeter subscribe={subscribeToLevel} paused={isPaused} />
          )}
          <p
            role="timer"
            aria-label="Recording length"
            className={cn(
              // As wide as 00:00, so the meter beside it stays put
              "min-w-[62px] text-right text-timer font-medium tabular-nums tracking-[-0.01em]",
              phase === "recording" ? "text-ink" : "text-ink-3"
            )}
          >
            {formatShortDuration(showsDuration ? duration : 0)}
          </p>
        </div>

        <div ref={scrollRef} className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          {hasText ? (
            <p
              aria-live="polite"
              dir="auto"
              className="prose-text select-text px-5 pt-1 pb-4 text-ink"
            >
              {rawText}
              {interimText && (
                <span className="text-ink-3">
                  {rawText && " "}
                  {interimText.trim()}
                </span>
              )}
            </p>
          ) : (
            emptyStage
          )}
        </div>

        {chunkStatuses.length > 0 && (
          <div className="shrink-0 border-t border-line px-5 py-2.5">
            <ChunkProgress statuses={chunkStatuses} />
          </div>
        )}
      </section>

      {error && (
        <Callout tone="danger" className="shrink-0">
          {error}
        </Callout>
      )}
      {/* The last recording's text takes the place of the empty state that says this */}
      {phase === "blocked" && hasText && (
        <Callout tone="warning" className="shrink-0">
          {setupProblem?.message}
        </Callout>
      )}
      {!error && hint && (
        <Callout tone="info" className="shrink-0">
          {hint}
        </Callout>
      )}

      {/* Transport. The main button never moves, whatever the state. */}
      <div className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-5 pt-1">
        <div className="flex justify-end">
          {isRecording && (
            <Button variant="ghost" onClick={handleCancel} className="animate-enter">
              <X size={14} />
              Cancel
            </Button>
          )}
        </div>
        <button
          type="button"
          onClick={button.onClick}
          disabled={phase === "transcribing"}
          aria-label={isRecording ? "Stop recording" : button.label}
          aria-describedby="record-button-label"
          className={cn(
            "flex size-[60px] items-center justify-center rounded-full text-on-accent shadow-overlay transition-[background-color,scale] active:scale-[0.97] disabled:bg-track disabled:text-ink disabled:shadow-none",
            button.cls
          )}
        >
          {button.icon}
        </button>
        <div>
          {isRecording && !isBrowserSpeech && (
            <Button
              variant="ghost"
              onClick={isPaused ? resumeRecording : pauseRecording}
              className="animate-enter"
            >
              {isPaused ? <Play size={14} /> : <Pause size={14} />}
              {isPaused ? "Resume" : "Pause"}
            </Button>
          )}
        </div>
        <p
          id="record-button-label"
          className="col-span-3 -mt-3 text-center text-label font-medium text-ink-2"
        >
          {button.label}
        </p>
      </div>

      <Toast message="Recording cancelled" show={cancelToast} />
    </div>
  );
}
