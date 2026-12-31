import { useNavigate } from "@tanstack/react-router";
import { Download, Mic, Settings } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ActionSelector } from "../components/ActionSelector";
import { ChunkProgress } from "../components/ChunkProgress";
import { LanguageSelector } from "../components/LanguageSelector";
import { LiveTranscript } from "../components/LiveTranscript";
import { RecordDock } from "../components/RecordDock";
import { Toast } from "../components/Toast";
import { ToneSelector } from "../components/ToneSelector";
import { Button } from "../components/ui/Button";
import { Callout } from "../components/ui/Callout";
import { Keys } from "../components/ui/Keys";
import { selectorTriggerCls } from "../components/ui/Selector";
import { type HandoffRef, useHandoff } from "../hooks/useHandoff";
import { useDownloadingModelId } from "../hooks/useLocalSttModels";
import { useRecording } from "../hooks/useRecording";
import { ENGINE_NAMES } from "../lib/engines";
import { formatMegabytes, formatShortDuration } from "../lib/formatters";
import { type STTProblem, findPacks, suggestPacks } from "../lib/languages";
import { cn } from "../lib/utils";
import type { LocalModel } from "../services/localSttService";
import { isInTauri } from "../services/sttService";
import { useRecordingStore } from "../stores/recordingStore";
import { useSettingsModalStore } from "../stores/settingsModalStore";
import { useSettingsStore } from "../stores/settingsStore";
import { useTranscriptStore } from "../stores/transcriptStore";

// ─── What the screen is doing ───

type Phase = "ready" | "recording" | "paused" | "transcribing";

/** Announced when it changes. Being ready needs no announcement. */
const PHASE_LABEL: Record<Phase, string> = {
  ready: "",
  recording: "Recording",
  paused: "Paused",
  transcribing: "Transcribing",
};

/** Stands where the text will be. */
const PLACEHOLDER: Record<Phase, string> = {
  ready: "",
  recording: "Start speaking. Text appears each time you pause.",
  paused: "Paused. Resume to keep going or stop to transcribe.",
  transcribing: "The transcript opens next.",
};

// ─── Idle ───

function getSetupLabel(problem: STTProblem): string {
  if (problem.needsDownload) return "Download a model to record";
  if (problem.needsLanguage) return "Choose a language to record";
  return "Set up transcription to record";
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
  const choices = problem.needsDownload ? suggestPacks(models ?? [], language, languages) : [];
  // Any model that helps, not only the suggested one
  const downloading = problem.needsDownload
    ? findPacks(models ?? [], language, languages).find((model) => model.id === downloadingId)
    : undefined;

  if (downloading) {
    return (
      <StageText
        title="Downloading a model"
        action={<Button onClick={onOpenSettings}>Show progress</Button>}
      >
        {downloading.label} ({formatMegabytes(downloading.sizeBytes)}). You can record as soon as
        it&apos;s done.
      </StageText>
    );
  }
  return (
    <StageText
      title={problem.title}
      action={
        <Button variant="primary" onClick={onOpenSettings}>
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
    </StageText>
  );
}

/** What the start button does or what it is waiting for. */
function StageText({
  title,
  children,
  action,
}: Readonly<{ title: string; children?: ReactNode; action?: ReactNode }>) {
  return (
    <>
      <h1 className="mt-5 text-title font-semibold tracking-[-0.01em] text-ink">{title}</h1>
      {children && (
        <div className="mt-1.5 max-w-[46ch] text-balance text-body text-ink-2">{children}</div>
      )}
      {action && <div className="mt-4">{action}</div>}
    </>
  );
}

/** The centre of the screen until a recording starts. */
function StartButton({
  handoff,
  problem,
  onClick,
}: Readonly<{ handoff: HandoffRef; problem: STTProblem | null; onClick: () => void }>) {
  const { groupRef, controlRef } = useHandoff<HTMLDivElement>(handoff);
  return (
    <div ref={groupRef}>
      <button
        ref={controlRef}
        type="button"
        onClick={onClick}
        aria-label={problem ? getSetupLabel(problem) : "Start recording"}
        aria-keyshortcuts={problem ? undefined : "Space"}
        title={problem ? getSetupLabel(problem) : "Start recording (Space)"}
        className={cn(
          "flex size-24 items-center [@media(min-height:800px)]:size-28 justify-center rounded-full transition-[background-color,scale] active:scale-[0.97]",
          // Not the thing to press yet: the button below it is
          problem
            ? "border border-line-strong bg-raised text-ink-3 hover:text-ink"
            : "bg-accent text-on-accent shadow-overlay hover:bg-accent-hover active:bg-accent-active"
        )}
      >
        <Mic size={36} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}

function LastRecording({
  id,
  text,
  duration,
}: Readonly<{ id: string; text: string; duration: number }>) {
  const navigate = useNavigate();
  return (
    <section
      aria-labelledby="last-recording-title"
      className="mx-auto w-full max-w-[640px] shrink-0 border-t border-line pt-3 pb-4"
    >
      <div className="flex items-center gap-2 text-label">
        <h2 id="last-recording-title" className="font-medium text-ink-2">
          Last recording
        </h2>
        <span className="tabular-nums text-ink-3">{formatShortDuration(duration)}</span>
        <Button
          size="sm"
          variant="ghost"
          className="-mr-2.5 ml-auto"
          onClick={() => void navigate({ to: "/transcript/$id", params: { id } })}
        >
          Open transcript
        </Button>
      </div>
      <p
        dir="auto"
        className="mt-0.5 line-clamp-3 select-text text-[14px] leading-[22px] text-ink-2 [overflow-wrap:anywhere]"
      >
        {text}
      </p>
    </section>
  );
}

// ─── Keyboard ───

/** Space belongs to whatever has the focus or lies on top of the page. */
function isSpaceTaken(e: KeyboardEvent): boolean {
  return (
    e.defaultPrevented ||
    e.metaKey ||
    e.ctrlKey ||
    e.altKey ||
    e.shiftKey ||
    (e.target !== document.body && e.target !== document.documentElement) ||
    document.querySelector("[role=dialog], [role=menu]") !== null
  );
}

/** Space presses the main button while nothing else has the focus. */
function useSpaceKey(onPress: (() => void) | null) {
  const onPressRef = useRef(onPress);
  onPressRef.current = onPress;

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== " " || isSpaceTaken(e)) return;
      e.preventDefault();
      if (!e.repeat) onPressRef.current?.();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
}

// ─── Page ───

export function RecordingPage() {
  const { isRecording, duration, language } = useRecordingStore();
  const dictationShortcut = useSettingsStore((s) => s.dictationShortcut);
  const holdsShortcut = useSettingsStore((s) => s.shortcutMode === "hold");
  const setSettingsOpen = useSettingsModalStore((s) => s.setOpen);

  const { sessions, currentId } = useTranscriptStore();
  const {
    toggleRecording,
    cancelRecording,
    pauseRecording,
    resumeRecording,
    error,
    notice,
    chunkStatuses,
    subscribeToLevel,
    engine,
    setupProblem,
    localModels,
    isPaused,
  } = useRecording();

  const handoff: HandoffRef = useRef(null);
  const [cancelToast, setCancelToast] = useState(false);
  // Until the transcript opens, also while no part is being transcribed yet or any more
  const [isStopping, setIsStopping] = useState(false);

  function handleToggle() {
    setIsStopping(isRecording);
    toggleRecording();
  }

  function handleCancel() {
    cancelRecording();
    setCancelToast(true);
    setTimeout(() => setCancelToast(false), 2000);
  }

  const rawText = sessions.find((s) => s.id === currentId)?.rawText ?? "";

  let phase: Phase = "ready";
  if (isRecording) phase = isPaused ? "paused" : "recording";
  // Without a session there was nothing to transcribe: it stopped before the microphone started
  else if (isStopping && currentId !== null) phase = "transcribing";

  const isBlocked = !isRecording && setupProblem !== null;
  useSpaceKey(phase === "transcribing" || isBlocked ? null : handleToggle);

  const openProblemSettings = () => setSettingsOpen(true, setupProblem?.section);

  return (
    <div className="flex h-full flex-col">
      <output className="sr-only">{PHASE_LABEL[phase]}</output>

      {/* What the recording will use */}
      <div className="flex shrink-0 items-center justify-center gap-1 px-8 pt-2 pb-1.5">
        <button
          type="button"
          title="Engine"
          onClick={() => setSettingsOpen(true, "transcription")}
          aria-label={`Engine: ${ENGINE_NAMES[engine]}. Change in Settings`}
          className={cn(selectorTriggerCls.line, "shrink-0")}
        >
          {ENGINE_NAMES[engine]}
          <Settings size={13} aria-hidden="true" className="text-ink-3" />
        </button>
        <LanguageSelector />
        <ToneSelector />
        <ActionSelector />
      </div>

      {phase === "ready" ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-8">
          <div className="my-auto flex flex-col items-center pt-5 pb-12 text-center">
            <StartButton
              handoff={handoff}
              problem={setupProblem}
              onClick={setupProblem ? openProblemSettings : handleToggle}
            />
            {setupProblem ? (
              <SetupState
                problem={setupProblem}
                language={language}
                models={localModels}
                onOpenSettings={openProblemSettings}
              />
            ) : (
              <StageText title="Start recording">
                {isInTauri() && dictationShortcut && (
                  <p className="flex items-center gap-1.5">
                    {holdsShortcut && "Hold"} <Keys shortcut={dictationShortcut} /> to dictate into
                    any app
                  </p>
                )}
              </StageText>
            )}
            {error && (
              <Callout tone="danger" className="mt-5 max-w-[460px] text-left">
                {error}
              </Callout>
            )}
          </div>
          {rawText !== "" && currentId !== null && (
            <LastRecording id={currentId} text={rawText} duration={duration} />
          )}
        </div>
      ) : (
        <>
          <LiveTranscript
            text={rawText}
            placeholder={PLACEHOLDER[phase]}
            live={phase !== "paused"}
          />
          <div className="flex shrink-0 flex-col items-center px-8 pt-1 pb-5">
            {notice && (
              <Callout tone="warning" className="mb-3 w-full max-w-[640px]">
                {notice}
              </Callout>
            )}
            {error && (
              <Callout tone="danger" className="mb-3 w-full max-w-[640px]">
                {error}
              </Callout>
            )}
            {/* Its line is always there, so the text above never moves for it. Parts that take
                no time to transcribe pass without a flash. */}
            <div className="mb-2.5 h-[17px]">
              {chunkStatuses.some((c) => c.status !== "done") && (
                <div className="animate-enter [animation-delay:400ms] [animation-fill-mode:backwards]">
                  <ChunkProgress statuses={chunkStatuses} />
                </div>
              )}
            </div>
            <RecordDock
              phase={phase}
              duration={duration}
              subscribeToLevel={subscribeToLevel}
              handoff={handoff}
              onCancel={handleCancel}
              onPause={pauseRecording}
              onResume={resumeRecording}
              onStop={handleToggle}
            />
          </div>
        </>
      )}

      <Toast message="Recording cancelled" show={cancelToast} />
    </div>
  );
}
