// Accès au modèle de langage, partagé par crohnbot, extract-day et explain-treatment (#270).
// Deux fournisseurs : Anthropic (défaut, comportement historique inchangé) et Groq (API compatible OpenAI), choisis par
// le secret LLM_PROVIDER ("groq" ; toute autre valeur ou son absence = Anthropic). Aucun garde-fou métier ici : les
// fonctions valident toujours la sortie du modèle elles-mêmes, quel que soit le fournisseur.
// Rien n'est journalisé : ni message du fournisseur, ni contenu envoyé (il pourrait contenir une phrase de patient).
// Secrets : ANTHROPIC_API_KEY ou GROQ_API_KEY (selon le fournisseur). Tests : ANTHROPIC_BASE_URL / GROQ_BASE_URL.
import Anthropic from 'npm:@anthropic-ai/sdk@1.8.0';

export type Provider = 'anthropic' | 'groq';
/** busy = limite du fournisseur (429) ; auth = clé refusée ; upstream = tout autre échec. */
export type LlmErrorKind = 'busy' | 'auth' | 'upstream';

export class LlmError extends Error {
  readonly kind: LlmErrorKind;
  constructor(kind: LlmErrorKind) {
    super(kind); // volontairement sans détail : le message du fournisseur pourrait contenir la question
    this.kind = kind;
  }
}

export interface ToolDef {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

export interface LlmRequest {
  model: string;
  maxTokens: number;
  system: string;
  messages: { role: 'user' | 'assistant'; content: string }[];
  /** Appel d'outil FORCÉ : le modèle doit répondre par cet outil (sortie structurée). */
  tool?: ToolDef;
  /** Réponses courtes et peu coûteuses (conversation) : honoré par Anthropic seulement. */
  lowEffort?: boolean;
}

export interface LlmResult {
  /** Texte de la réponse (vide si le modèle n'a répondu que par un appel d'outil). */
  text: string;
  /** Arguments de l'outil forcé, ou null s'il n'a pas été appelé ou si ses arguments sont illisibles. */
  toolInput: unknown;
  stop: 'end' | 'max_tokens' | 'refusal';
}

export const provider = (): Provider => (Deno.env.get('LLM_PROVIDER') === 'groq' ? 'groq' : 'anthropic');

/** Clé du fournisseur choisi, ou undefined : la fonction répond alors « not_configured » avant tout quota. */
export const llmApiKey = (): string | undefined =>
  Deno.env.get(provider() === 'groq' ? 'GROQ_API_KEY' : 'ANTHROPIC_API_KEY') || undefined;

/** Modèle : secret propre à la fonction s'il existe, sinon le défaut du fournisseur choisi. */
export const modelFor = (envName: string, defaults: Record<Provider, string>): string =>
  Deno.env.get(envName) || defaults[provider()];

const TIMEOUT_MS = 60_000;
const MAX_ATTEMPTS = 3; // 1 essai + 2 reprises, comme maxRetries: 2 du SDK Anthropic
const MAX_WAIT_MS = 2_000;

export async function complete(apiKey: string, req: LlmRequest): Promise<LlmResult> {
  return provider() === 'groq' ? await completeGroq(apiKey, req) : await completeAnthropic(apiKey, req);
}

// ---------- Anthropic (comportement historique) ----------
async function completeAnthropic(apiKey: string, req: LlmRequest): Promise<LlmResult> {
  const anthropic = new Anthropic({ apiKey, maxRetries: 2, timeout: TIMEOUT_MS });
  try {
    const response = await anthropic.messages.create({
      model: req.model,
      max_tokens: req.maxTokens,
      ...(req.lowEffort ? { output_config: { effort: 'low' as const } } : {}),
      system: req.system,
      ...(req.tool
        ? {
            tools: [req.tool as unknown as Anthropic.Tool],
            tool_choice: { type: 'tool' as const, name: req.tool.name },
          }
        : {}),
      messages: req.messages,
    });
    const text = response.content
      .flatMap((block) => (block.type === 'text' ? [block.text] : []))
      .join('\n')
      .trim();
    const call = req.tool
      ? response.content.find((b) => b.type === 'tool_use' && b.name === req.tool!.name)
      : undefined;
    const stop =
      response.stop_reason === 'refusal'
        ? 'refusal'
        : response.stop_reason === 'max_tokens'
          ? 'max_tokens'
          : 'end';
    return { text, toolInput: call && call.type === 'tool_use' ? call.input : null, stop };
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) throw new LlmError('busy');
    if (error instanceof Anthropic.AuthenticationError) throw new LlmError('auth');
    throw new LlmError('upstream');
  }
}

// ---------- Groq (API compatible OpenAI : /chat/completions) ----------
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Attente avant reprise : en-tête retry-after (secondes) si présent, sinon 0,5 s × tentative ; plafonnée à 2 s. */
const waitMs = (res: Response | null, attempt: number) => {
  const seconds = Number(res?.headers.get('retry-after'));
  const wanted = Number.isFinite(seconds) && res?.headers.has('retry-after') ? seconds * 1000 : 500 * attempt;
  return Math.min(MAX_WAIT_MS, Math.max(0, wanted));
};

async function completeGroq(apiKey: string, req: LlmRequest): Promise<LlmResult> {
  const base = (Deno.env.get('GROQ_BASE_URL') || 'https://api.groq.com/openai/v1').replace(/\/+$/, '');
  const body = JSON.stringify({
    model: req.model,
    max_tokens: req.maxTokens,
    messages: [{ role: 'system', content: req.system }, ...req.messages],
    ...(req.tool
      ? {
          temperature: 0, // sortie structurée : on veut la réponse la plus stable, pas de la variété
          tools: [
            {
              type: 'function',
              function: {
                name: req.tool.name,
                description: req.tool.description,
                parameters: req.tool.input_schema,
              },
            },
          ],
          tool_choice: { type: 'function', function: { name: req.tool.name } },
        }
      : {}),
  });

  let res: Response | null = null;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      res = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      res = null; // réseau coupé ou délai dépassé
    }
    const retryable = res === null || res.status === 429 || res.status >= 500;
    if (!retryable || attempt === MAX_ATTEMPTS) break;
    await res?.body?.cancel();
    await sleep(waitMs(res, attempt));
  }

  if (res === null) throw new LlmError('upstream');
  if (res.status === 401 || res.status === 403) throw new LlmError('auth');
  if (res.status === 429) throw new LlmError('busy');
  if (!res.ok) throw new LlmError('upstream');

  let data: unknown;
  try {
    data = await res.json();
  } catch {
    throw new LlmError('upstream');
  }
  const choice = (data as { choices?: Record<string, unknown>[] })?.choices?.[0];
  const message = choice?.message as
    { content?: unknown; tool_calls?: { function?: { name?: unknown; arguments?: unknown } }[] } | undefined;
  if (!choice || !message) throw new LlmError('upstream');

  let toolInput: unknown = null;
  if (req.tool) {
    const fn = message.tool_calls?.find((c) => c.function?.name === req.tool!.name)?.function;
    if (fn && typeof fn.arguments === 'string') {
      try {
        toolInput = JSON.parse(fn.arguments);
      } catch {
        toolInput = null; // arguments illisibles : traités comme « aucun outil appelé » par les garde-fous
      }
    }
  }
  const finish = choice.finish_reason;
  const stop = finish === 'content_filter' ? 'refusal' : finish === 'length' ? 'max_tokens' : 'end';
  return { text: typeof message.content === 'string' ? message.content.trim() : '', toolInput, stop };
}
