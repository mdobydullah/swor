import {
  type ApiTarget,
  describeConnectionError,
  describeModelListError,
  describeTimeoutError,
  describeUnreadableReply,
} from "../lib/apiError";
import { MODEL_LIST_TIMEOUT_MS } from "../lib/constants";
import { RequestTimeoutError, httpGet } from "../lib/http";
import { type ListedModel, parseModelList } from "../lib/modelList";
import type { ProviderServer } from "../lib/providerSetup";

type Feature = ApiTarget["feature"];

/** One list serves both features, so the message is only made once it is known where it shows. */
export class ModelListError extends Error {
  /** Written for the user. */
  readonly describe: (feature: Feature) => string;

  constructor(describe: (feature: Feature) => string) {
    super("The models couldn't be listed.");
    this.name = "ModelListError";
    this.describe = describe;
  }
}

/** Ask a provider which models it has. Rejects with a `ModelListError`. */
export async function listProviderModels({
  provider,
  baseUrl,
  apiKey,
}: ProviderServer): Promise<ListedModel[]> {
  const target = (feature: Feature): ApiTarget => ({
    provider,
    model: "",
    feature,
    secrets: [apiKey],
  });

  let response: Response;
  let body: string;
  try {
    response = await httpGet(
      `${baseUrl}/models`,
      apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
      MODEL_LIST_TIMEOUT_MS
    );
    body = await response.text();
  } catch (err) {
    const describe =
      err instanceof RequestTimeoutError ? describeTimeoutError : describeConnectionError;
    throw new ModelListError((feature) => describe(target(feature)));
  }

  if (!response.ok) {
    const { status } = response;
    throw new ModelListError((feature) => describeModelListError(status, body, target(feature)));
  }

  let models: ListedModel[] | null = null;
  try {
    models = parseModelList(JSON.parse(body), provider);
  } catch {
    // Not JSON: reported below
  }
  if (models === null) {
    throw new ModelListError((feature) => describeUnreadableReply(body, target(feature)));
  }
  return models;
}
