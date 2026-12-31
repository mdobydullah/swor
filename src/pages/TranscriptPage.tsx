import { useNavigate, useParams } from "@tanstack/react-router";
import { Check, Copy, Mic, Save } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../components/ui/Button";
import { Callout } from "../components/ui/Callout";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import type { Dictionary } from "../lib/dictionary";
import {
  countWords,
  formatDateTime,
  formatShortDuration,
  formatWordCount,
} from "../lib/formatters";
import { AUTO, type SavedLanguage, getLanguage } from "../lib/languages";
import type { ProviderConnection } from "../lib/providerSetup";
import { getSelectableTones, getToneLabel, getTranscriptTone } from "../lib/tones";
import { cn } from "../lib/utils";
import { cleanText, resolveIntelligence } from "../services/llmService";
import { getTranscriptById, saveTranscript } from "../services/storageService";
import { useRecordingStore } from "../stores/recordingStore";
import { useSettingsModalStore } from "../stores/settingsModalStore";
import { useSettingsStore } from "../stores/settingsStore";
import { useTranscriptStore } from "../stores/transcriptStore";
import type { SessionCleanup, TranscriptSession } from "../stores/transcriptStore";
import type { AIAction } from "../types/aiAction";
import type { Tone } from "../types/tone";
import type { Transcript } from "../types/transcript";

async function runActionsInSequence(
  text: string,
  tone: Tone,
  language: SavedLanguage,
  actions: AIAction[],
  config: ProviderConnection,
  dictionary: Dictionary
): Promise<string> {
  let result = text;
  for (const action of actions) {
    result = await cleanText(result, tone, language, config, dictionary, action);
  }
  return result;
}

interface SessionUpdate {
  cleanText?: string;
  tone?: Tone;
  cleanup?: SessionCleanup;
}

function describeFailure(err: unknown): SessionCleanup {
  const reason = err instanceof Error ? err.message : "Cleanup failed. Check your API key.";
  return { status: "failed", reason };
}

export function TranscriptPage() {
  const { id } = useParams({ strict: false });
  const navigate = useNavigate();
  const openSettings = useSettingsModalStore((s) => s.setOpen);

  const setCleanText = useTranscriptStore((s) => s.setCleanText);
  const setCleanup = useTranscriptStore((s) => s.setCleanup);
  const setSessionTone = useTranscriptStore((s) => s.setTone);
  const storeSession = useTranscriptStore((s) => (id ? s.getSession(id) : undefined));

  const aiActions = useSettingsStore((s) => s.aiActions);
  const tones = useSettingsStore((s) => s.tones);
  const selectedActionIds = useRecordingStore((s) => s.selectedActionIds);
  const actionsToRun = selectedActionIds
    .map((id) => aiActions.find((a) => a.id === id))
    .filter((a): a is NonNullable<typeof a> => !!a && a.enabled);
  const cleanupEnabled = actionsToRun.length > 0;
  const intelligence = resolveIntelligence(useSettingsStore());
  const dictionary: Dictionary = {
    terms: useSettingsStore((s) => s.dictionaryTerms),
    replacements: useSettingsStore((s) => s.dictionaryReplacements),
  };

  const [historySession, setHistorySession] = useState<TranscriptSession | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [isReprocessing, setIsReprocessing] = useState(false);
  // A tone was asked for while Intelligence is not set up
  const [reprocessRefused, setReprocessRefused] = useState(false);

  const lookedUpIdRef = useRef<string | null>(null);

  // Load from history storage if not in in-memory store
  useEffect(() => {
    // Look each id up once: a missing transcript would otherwise be searched for forever
    if (storeSession || !id || lookedUpIdRef.current === id) return;
    lookedUpIdRef.current = id;
    setLoadingHistory(true);
    getTranscriptById(id)
      .then((t) => {
        if (t) {
          setHistorySession({
            id: t.id,
            createdAt: t.createdAt,
            durationSeconds: t.durationSeconds,
            language: t.language,
            languageName: t.languageName,
            toneMode: t.toneMode,
            toneName: t.toneName,
            rawText: t.rawText,
            cleanText: t.cleanText,
          });
        }
      })
      .finally(() => setLoadingHistory(false));
  }, [id, storeSession]);

  // A transcript opened from History lives here, not in the store, so update both
  const updateSession = useCallback(
    (sessionId: string, { cleanText, tone, cleanup }: SessionUpdate) => {
      if (cleanText !== undefined) setCleanText(sessionId, cleanText);
      if (tone) setSessionTone(sessionId, tone);
      if (cleanup) setCleanup(sessionId, cleanup);
      const updates: Partial<TranscriptSession> = {
        ...(cleanText !== undefined && { cleanText }),
        ...(tone && { toneMode: tone.id, toneName: tone.name }),
        ...(cleanup && { cleanup }),
      };
      setHistorySession((prev) => (prev?.id === sessionId ? { ...prev, ...updates } : prev));
    },
    [setCleanText, setCleanup, setSessionTone]
  );

  const session = storeSession ?? historySession ?? undefined;

  /** Clean up the original text in the transcript's own tone. */
  async function runCleanup({ id, rawText, ...details }: TranscriptSession) {
    if (!intelligence.ready) return;
    updateSession(id, { cleanup: { status: "running" } });
    const tone = getTranscriptTone(details.toneMode, tones);
    try {
      const cleaned = await runActionsInSequence(
        rawText,
        tone,
        { code: details.language, name: details.languageName },
        actionsToRun,
        intelligence.config,
        dictionary
      );
      // With the tone too: it is another one if the transcript's own was deleted
      updateSession(id, { cleanText: cleaned, tone, cleanup: { status: "done" } });
    } catch (err) {
      updateSession(id, { cleanup: describeFailure(err) });
    }
  }

  // Once per recording, when its transcript opens. Coming back to it or opening one from History
  // never sends anything: there is a button for that.
  // biome-ignore lint/correctness/useExhaustiveDependencies: later changes to the settings don't start a cleanup
  useEffect(() => {
    // From the store, as this can run twice before the next render
    const opened = id ? useTranscriptStore.getState().getSession(id) : undefined;
    if (!opened?.rawText || opened.cleanup) return;
    if (cleanupEnabled && intelligence.ready) void runCleanup(opened);
    else setCleanup(opened.id, { status: "skipped" });
  }, [id]);

  async function handleReprocess(newTone: Tone) {
    if (!session || !cleanupEnabled || isReprocessing) return;
    if (!intelligence.ready) {
      setReprocessRefused(true);
      return;
    }

    updateSession(session.id, { tone: newTone });
    setIsReprocessing(true);

    try {
      const cleaned = await runActionsInSequence(
        session.rawText,
        newTone,
        { code: session.language, name: session.languageName },
        actionsToRun,
        intelligence.config,
        dictionary
      );
      updateSession(session.id, { cleanText: cleaned, cleanup: { status: "done" } });
    } catch (err: unknown) {
      updateSession(session.id, { cleanup: describeFailure(err) });
    } finally {
      setIsReprocessing(false);
    }
  }

  async function handleCopy() {
    const text = session?.cleanText || session?.rawText || "";
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleSave() {
    if (!session) return;
    const text = session.cleanText || session.rawText || "";
    const { transcriptionFailure: _, cleanup: __, ...savedFields } = session;
    const transcript: Transcript = {
      ...savedFields,
      wordCount: countWords(text),
    };
    await saveTranscript(transcript);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  if (!session) {
    return (
      <div className={pageCls}>
        <PageHeader title="Transcript" />
        {loadingHistory ? (
          <TextSkeleton label="Loading transcript" />
        ) : (
          <EmptyState
            title="Transcript not found"
            action={<Button onClick={() => void navigate({ to: "/history" })}>Open History</Button>}
          >
            It may have been deleted or never saved to History.
          </EmptyState>
        )}
      </div>
    );
  }

  if (session.transcriptionFailure && !session.rawText) {
    return (
      <div className={pageCls}>
        <PageHeader
          title="Transcript"
          meta={[
            formatDateTime(session.createdAt),
            formatShortDuration(session.durationSeconds),
          ].join(" · ")}
        />
        <EmptyState
          title="This recording couldn't be transcribed"
          action={
            <Button variant="primary" onClick={() => void navigate({ to: "/" })}>
              <Mic size={14} />
              Record again
            </Button>
          }
        >
          <p role="alert" className="select-text text-ink-2 [overflow-wrap:anywhere]">
            {session.transcriptionFailure}
          </p>
        </EmptyState>
      </div>
    );
  }

  const isBusy = session.cleanup?.status === "running" || isReprocessing;
  const cleanupError = session.cleanup?.status === "failed" ? session.cleanup.reason : null;
  const canReprocess = cleanupEnabled && session.rawText !== "";
  const canCleanUp = canReprocess && !isBusy && intelligence.ready && session.cleanText === "";
  const outputText = session.cleanText || session.rawText;
  // Without a cleaned version the original is the output, so don't print it twice
  const showsOriginal = session.rawText !== "" && (isBusy || outputText !== session.rawText);

  return (
    <div className={pageCls}>
      <PageHeader
        title="Transcript"
        meta={[
          formatDateTime(session.createdAt),
          formatShortDuration(session.durationSeconds),
          ...(session.language === AUTO
            ? []
            : [getLanguage({ code: session.language, name: session.languageName }).label]),
          getToneLabel(session.toneMode, tones, session.toneName),
          formatWordCount(countWords(outputText)),
        ].join(" · ")}
        actions={
          <>
            <Button onClick={() => void handleCopy()} disabled={!outputText}>
              {copied ? <Check size={14} className="text-success-ink" /> : <Copy size={14} />}
              {copied ? "Copied" : "Copy"}
            </Button>
            <Button onClick={() => void handleSave()}>
              {saved ? <Check size={14} className="text-success-ink" /> : <Save size={14} />}
              {saved ? "Saved" : "Save"}
            </Button>
            <Button variant="primary" onClick={() => void navigate({ to: "/" })}>
              <Mic size={14} />
              New recording
            </Button>
          </>
        }
      />

      <div className="-mx-6 min-h-0 flex-1 overflow-y-auto border-t border-line px-6 pt-5 pb-6">
        <div className="grid min-h-full content-start gap-6 lg:grid-cols-[minmax(0,1fr)_264px] lg:content-stretch lg:gap-7">
          <div className="flex max-w-[640px] flex-col gap-4">
            {session.transcriptionFailure && (
              <Callout tone="warning">
                Part of the recording is missing from the transcript: {session.transcriptionFailure}
              </Callout>
            )}
            {!cleanupEnabled && !session.cleanText && (
              <Callout
                tone="info"
                action={
                  <Button size="sm" onClick={() => openSettings(true, "actions")}>
                    Open Settings
                  </Button>
                }
              >
                No action was selected, so this is the original text.
              </Callout>
            )}
            {cleanupEnabled && !intelligence.ready && (
              <Callout
                tone="warning"
                action={
                  <Button size="sm" onClick={() => openSettings(true, "intelligence")}>
                    Open Settings
                  </Button>
                }
              >
                {outputText === session.rawText && "This is the original text, not cleaned up. "}
                {intelligence.reason}
              </Callout>
            )}
            {cleanupEnabled && cleanupError && !isBusy && (
              <Callout
                tone="danger"
                action={
                  intelligence.ready && (
                    <Button size="sm" onClick={() => void runCleanup(session)}>
                      Try again
                    </Button>
                  )
                }
              >
                {cleanupError}
              </Callout>
            )}
            {canCleanUp && !cleanupError && (
              <Callout
                tone="info"
                action={
                  <Button size="sm" onClick={() => void runCleanup(session)}>
                    Clean up
                  </Button>
                }
              >
                This is the original text, not cleaned up.
              </Callout>
            )}

            {isBusy ? (
              <TextSkeleton
                label={isReprocessing ? "Re-processing the text…" : "Cleaning up the text…"}
              />
            ) : (
              <p
                dir="auto"
                className={cn(
                  "prose-text animate-enter select-text",
                  outputText ? "text-ink" : "text-ink-3"
                )}
              >
                {outputText || "No speech was captured."}
              </p>
            )}
          </div>

          {(canReprocess || showsOriginal) && (
            <aside className="flex max-w-[640px] flex-col gap-5 border-line max-lg:border-t max-lg:pt-5 lg:border-l lg:pl-6">
              {canReprocess && (
                <section>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h2 id="reprocess-title" className="text-body font-medium text-ink">
                      Re-process as
                    </h2>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="-my-1 -mr-2.5"
                      onClick={() => openSettings(true, "tones")}
                    >
                      Manage tones
                    </Button>
                  </div>
                  <fieldset
                    disabled={isBusy}
                    aria-labelledby="reprocess-title"
                    className="flex flex-wrap gap-1.5"
                  >
                    {getSelectableTones(tones).map((tone) => {
                      const active = session.toneMode === tone.id;
                      return (
                        <button
                          key={tone.id}
                          type="button"
                          aria-pressed={active}
                          title={active ? "Run this tone again" : undefined}
                          onClick={() => void handleReprocess(tone)}
                          className={cn(
                            "h-control-sm max-w-full truncate rounded-control border px-2.5 text-label font-medium transition-colors disabled:opacity-45",
                            active
                              ? "border-accent-line bg-accent-subtle text-accent-ink enabled:hover:border-accent"
                              : "border-line text-ink-2 enabled:hover:border-line-strong enabled:hover:bg-hover enabled:hover:text-ink enabled:active:bg-pressed"
                          )}
                        >
                          <bdi>{tone.name}</bdi>
                        </button>
                      );
                    })}
                  </fieldset>
                  {reprocessRefused && !intelligence.ready && (
                    <p role="alert" className="mt-2 text-label text-warning-ink">
                      Can't re-process yet. {intelligence.reason}
                    </p>
                  )}
                </section>
              )}

              {showsOriginal && (
                <section>
                  <h2 className="mb-1.5 text-body font-medium text-ink">Original</h2>
                  <p
                    dir="auto"
                    className="select-text whitespace-pre-wrap text-[14px] leading-[1.7] text-ink-2 [overflow-wrap:anywhere]"
                  >
                    {session.rawText}
                  </p>
                </section>
              )}
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}

const pageCls = "flex h-full flex-col gap-4 px-6 pt-2";

/** Lines of text on their way, with the reason they aren't here yet. */
function TextSkeleton({ label }: Readonly<{ label: string }>) {
  return (
    <output className="block">
      <p className="mb-3 text-body text-ink-3">{label}</p>
      <div aria-hidden="true" className="flex max-w-[640px] animate-skeleton flex-col gap-3.5">
        {["w-full", "w-[92%]", "w-[97%]", "w-[58%]"].map((width) => (
          <span key={width} className={cn("h-3 rounded-full bg-pressed", width)} />
        ))}
      </div>
    </output>
  );
}
