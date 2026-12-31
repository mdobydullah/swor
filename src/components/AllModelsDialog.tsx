import { Check, X } from "lucide-react";
import { useId, useState } from "react";
import { formatMegabytes } from "../lib/formatters";
import { searchLanguages } from "../lib/languages";
import { cn } from "../lib/utils";
import type { LocalModel } from "../services/localSttService";
import { IconButton } from "./ui/Button";
import { Dialog } from "./ui/Dialog";
import { SearchList, type SearchOption } from "./ui/SearchList";

interface AllModelsDialogProps {
  open: boolean;
  models: readonly LocalModel[];
  downloadingId: string | null;
  /** While something is downloaded or deleted nothing else can be chosen. */
  isBusy: boolean;
  onDownload: (id: string) => void;
  onClose: () => void;
}

/** Every on-device model, to be found by any name of its languages. */
export function AllModelsDialog({ open, ...props }: Readonly<AllModelsDialogProps>) {
  const titleId = useId();
  return (
    <Dialog
      open={open}
      onClose={props.onClose}
      labelledBy={titleId}
      className="mx-4 flex h-[min(460px,calc(100vh-32px))] w-[440px] flex-col"
    >
      <Content titleId={titleId} {...props} />
    </Dialog>
  );
}

/** The models for the languages that match, best match first. */
function searchModels(models: readonly LocalModel[], query: string): LocalModel[] {
  if (query.trim() === "") return [...models].sort((a, b) => a.label.localeCompare(b.label));
  const found = new Set<LocalModel>();
  for (const { code } of searchLanguages(query)) {
    for (const model of models) if (model.languages.includes(code)) found.add(model);
  }
  return [...found];
}

function Content({
  titleId,
  models,
  downloadingId,
  isBusy,
  onDownload,
  onClose,
}: Readonly<Omit<AllModelsDialogProps, "open"> & { titleId: string }>) {
  const [query, setQuery] = useState("");

  const results = searchModels(models, query);
  const options = results.map(({ id, label, sizeBytes, installed }): SearchOption => {
    let status = formatMegabytes(sizeBytes);
    if (installed) status = "Installed";
    else if (id === downloadingId) status = "Downloading";
    return {
      id,
      disabled: installed || isBusy,
      onChoose: () => onDownload(id),
      content: (
        <>
          <span className={cn("min-w-0 flex-1", (installed || isBusy) && "text-ink-3")}>
            {label}
          </span>
          <span className="flex shrink-0 items-center gap-1 text-label tabular-nums text-ink-3">
            {installed && <Check size={13} aria-hidden="true" />}
            {status}
          </span>
        </>
      ),
    };
  });

  return (
    <>
      <div className="flex shrink-0 items-center gap-1 px-4 pt-3.5 pb-2.5">
        <h2 id={titleId} className="mr-auto text-[15px] font-semibold leading-snug text-ink">
          On-device models
        </h2>
        <IconButton label="Close" icon={<X size={16} />} onClick={onClose} className="-mr-1.5" />
      </div>
      <SearchList
        label="Search languages"
        listLabel="On-device models"
        placeholder="Search by language"
        query={query}
        onQueryChange={setQuery}
        options={options}
        note={
          <p className="mt-2 text-label text-ink-3">
            {isBusy
              ? "You can choose another model when the current download or removal is done."
              : "Choose a model to download it. One model covers all the languages in its name."}
          </p>
        }
        empty={
          results.length === 0 && (
            <p className="px-2.5 pt-2.5 pb-3 text-body text-ink-3 [overflow-wrap:anywhere]">
              No on-device model matches &ldquo;{query.trim()}&rdquo;. Another provider may know the
              language.
            </p>
          )
        }
      />
    </>
  );
}
