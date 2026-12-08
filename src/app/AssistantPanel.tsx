import React, { useEffect, useRef, useState } from 'react';
import { AI_MODELS, type AiReasoningEffort, type AiSettings } from '../ai/types';
import { takesReasoningEffort, takesTools } from '../ai/providerModels';
import { createAiTransport } from '../platform/aiTransport';
import { useAssistantStore } from './assistantStore';

/**
 * E29 — the bench assistant in the panel.
 *
 * The chat lives in the inspector (a narrow column) and can be opened wide
 * over the canvas — the maker reads a lot of text and long command lines.
 * The settings (the key, the endpoint, the model, how deep it thinks and
 * whether it asks before it acts) are in a drawer under the chat.
 */

const REASONING_EFFORTS: AiReasoningEffort[] = ['low', 'medium', 'high', 'xhigh', 'max'];

/**
 * The models the drawer offers.
 *
 * The known models of the provider, plus the model of the maker when it is
 * something else — a maker who points the assistant at another
 * OpenAI-compatible endpoint keeps their own model in the list. After the
 * key test, the catalogue of the provider joins it.
 */
function modelOptions(current: string, catalogue: string[] = []): string[] {
  const models = [...AI_MODELS];
  for (const model of catalogue) {
    if (!models.includes(model)) models.push(model);
  }
  if (current && !models.includes(current)) models.unshift(current);
  return models;
}

function ApprovalCard(): React.ReactElement | null {
  const approval = useAssistantStore((state) => state.approval);
  const approve = useAssistantStore((state) => state.approve);
  const dismiss = useAssistantStore((state) => state.dismiss);
  if (!approval) return null;
  return (
    <div className="assistant-approval" role="group" aria-label="Action waiting for approval">
      <div className="assistant-approval-title">{approval.title}</div>
      <code className="assistant-approval-detail mono">{approval.detail}</code>
      <div className="assistant-approval-actions">
        <button type="button" onClick={approve} aria-label="Run this command">
          Run
        </button>
        <button type="button" onClick={dismiss} aria-label="Dismiss this command">
          Dismiss
        </button>
      </div>
    </div>
  );
}

function Transcript(): React.ReactElement {
  const messages = useAssistantStore((state) => state.messages);
  const busy = useAssistantStore((state) => state.busy);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [messages.length, busy]);

  if (messages.length === 0) {
    return (
      <p className="assistant-hint">
        Ask for a tip, or ask it to draw something. It knows the workflow, the commands, the numbers of the
        workshop and the bench tips — and it can run the app&rsquo;s own commands (never anything else).
      </p>
    );
  }

  return (
    <div className="assistant-transcript" data-testid="assistant-transcript">
      {messages.map((message) => (
        <div key={message.id} className={`assistant-message assistant-message-${message.role}`}>
          <div className="assistant-message-role">{message.role === 'maker' ? 'You' : 'Assistant'}</div>
          <div className="assistant-message-text">{message.text}</div>
          {message.commands.length > 0 ? (
            <ul className="assistant-command-log">
              {message.commands.map((command, index) => (
                <li key={`${message.id}-${index}`} className={command.ok ? 'ok' : 'failed'}>
                  <code className="mono">{command.command}</code>
                  <span>{command.ok ? ' — done' : ' — refused'}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ))}
      {busy ? <div className="assistant-busy">The assistant is working…</div> : null}
      <div ref={endRef} />
    </div>
  );
}

function Composer(): React.ReactElement {
  const send = useAssistantStore((state) => state.send);
  const busy = useAssistantStore((state) => state.busy);
  const [text, setText] = useState('');

  const submit = () => {
    const value = text;
    setText('');
    void send(value);
  };

  return (
    <div className="assistant-composer">
      <textarea
        className="assistant-input"
        aria-label="Message the assistant"
        placeholder="Ask for a tip, or ask for a change…"
        rows={3}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            submit();
          }
        }}
      />
      <button type="button" onClick={submit} disabled={busy || !text.trim()} aria-label="Send to the assistant">
        Send
      </button>
    </div>
  );
}

/** The result of the key test in the settings drawer. */
interface KeyTestResult {
  ok: boolean;
  message: string;
}

/**
 * Another chat model from the catalogue of the provider.
 *
 * The catalogue holds embedding and guard models too, which cannot answer a
 * chat — the probe of the key test needs a model that talks.
 */
function chatModelFrom(catalogue: string[], exclude: string): string | undefined {
  const skip = /(embed|retriev|clip|guard|safety|video|image|vision|ocr|code)/i;
  const preferred = catalogue.filter((model) => model !== exclude && !skip.test(model));
  const first = preferred.find((model) => /(nemotron|llama|kimi|deepseek|mistral)/i.test(model));
  return first ?? preferred[0];
}

function SettingsDrawer(): React.ReactElement {
  const settings = useAssistantStore((state) => state.settings);
  const hasKey = useAssistantStore((state) => state.hasKey);
  const saveSettings = useAssistantStore((state) => state.saveSettings);
  const transport = useAssistantStore((state) => state.transport);
  const [draft, setDraft] = useState<AiSettings>(settings);
  const [saved, setSaved] = useState(false);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<KeyTestResult | null>(null);
  const [catalogue, setCatalogue] = useState<string[]>([]);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const submit = async () => {
    await saveSettings(draft);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  /**
   * Test the key and read the catalogue of the provider.
   *
   * The catalogue says which models NVIDIA serves (it is public); the tiny
   * call says whether the key is accepted. A key with a space at the end and
   * a wrong key look the same to NVIDIA — the app tells them apart here.
   */
  const runTest = async () => {
    setTesting(true);
    setTest(null);
    try {
      const key = draft.apiKey.trim();
      const active = transport ?? createAiTransport();
      const catalogueResult = await active.models?.({ baseUrl: draft.baseUrl, apiKey: key });
      const models = catalogueResult?.ok ? (catalogueResult.models ?? []) : [];
      if (models.length > 0) setCatalogue(models);
      const served = models.length === 0 || models.includes(draft.model);
      const answer = await active.chat({
        baseUrl: draft.baseUrl,
        model: draft.model,
        apiKey: key,
        messages: [{ role: 'user', content: 'ping' }],
        tools: [],
        reasoningEffort: draft.reasoningEffort
      });
      if (answer.ok) {
        setTest({
          ok: true,
          message:
            `The key works${served ? '' : ", but the model " + draft.model + " is not in the catalogue of NVIDIA"}. ` +
            `NVIDIA serves ${models.length} model${models.length === 1 ? '' : 's'}.`
        });
        return;
      }
      const reason = answer.message ?? 'The call failed.';
      const hint = served
        ? ''
        : ` The model ${draft.model} is not in NVIDIA's catalogue - pick another one below.`;
      // A refused key and a refused model look the same to NVIDIA. Another
      // model from the catalogue tells them apart: if that one answers, the
      // key is good and only this model is out of reach.
      const alternative = chatModelFrom(models, draft.model);
      if (alternative) {
        const second = await active.chat({
          baseUrl: draft.baseUrl,
          model: alternative,
          apiKey: key,
          messages: [{ role: 'user', content: 'ping' }],
          tools: [],
          reasoningEffort: draft.reasoningEffort
        });
        if (second.ok) {
          setTest({
            ok: false,
            message:
              `The key works: NVIDIA refused the model ${draft.model}, but ${alternative} answered. ` +
              'Pick that one in the list below.'
          });
          return;
        }
      }
      setTest({ ok: false, message: `${reason}${hint}` });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setTest({ ok: false, message: `The test failed: ${message}` });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="assistant-settings">
      <label>
        <span>API key</span>
        <input
          type="password"
          aria-label="NVIDIA API key"
          placeholder={hasKey ? 'A key is saved' : 'Paste the NVIDIA key'}
          value={draft.apiKey}
          onChange={(event) => setDraft({ ...draft, apiKey: event.target.value })}
        />
      </label>
      <label>
        <span>Endpoint</span>
        <input
          type="text"
          aria-label="Base URL"
          value={draft.baseUrl}
          onChange={(event) => setDraft({ ...draft, baseUrl: event.target.value })}
        />
      </label>
      <label>
        <span>Model</span>
        <select
          aria-label="Model"
          value={draft.model}
          onChange={(event) => setDraft({ ...draft, model: event.target.value })}
        >
          {modelOptions(draft.model, catalogue).map((model) => (
            <option key={model} value={model}>
              {model}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>Thinking</span>
        <select
          aria-label="Reasoning effort"
          value={draft.reasoningEffort}
          onChange={(event) => setDraft({ ...draft, reasoningEffort: event.target.value as AiReasoningEffort })}
        >
          {REASONING_EFFORTS.map((effort) => (
            <option key={effort} value={effort}>
              {effort}
            </option>
          ))}
        </select>
      </label>
      {takesReasoningEffort(draft.baseUrl, draft.model) ? null : (
        <p className="assistant-settings-note">
          This model does not take a thinking depth — it thinks by itself and the answer carries the thinking.
        </p>
      )}
      {takesTools(draft.baseUrl, draft.model) ? null : (
        <p className="assistant-settings-note">
          This model takes no tools — it can talk, but it cannot run the commands of the app.
        </p>
      )}
      <label className="assistant-settings-check">
        <input
          type="checkbox"
          aria-label="Ask before every command"
          checked={draft.confirmActions}
          onChange={(event) => setDraft({ ...draft, confirmActions: event.target.checked })}
        />
        <span>Ask before every command</span>
      </label>
      <div className="assistant-settings-actions">
        <button type="button" onClick={() => void submit()}>
          Save settings
        </button>
        {saved ? <span className="assistant-settings-saved">Saved</span> : null}
        <button type="button" onClick={() => void runTest()} disabled={testing} aria-label="Test the key">
          {testing ? 'Testing…' : 'Test the key'}
        </button>
      </div>
      {test ? (
        <p className={`assistant-settings-test${test.ok ? ' ok' : ' failed'}`} role="status">
          {test.message}
        </p>
      ) : null}
      <p className="assistant-settings-note">
        The assistant talks to <strong>NVIDIA</strong> — the key comes from <span className="mono">build.nvidia.com</span>,
        where NVIDIA hosts the model free of charge for a trial account.
      </p>
      <p className="assistant-settings-note">
        The key stays outside the project: in the user-data folder of the desktop build, in this browser&rsquo;s
        storage otherwise. It never travels with a shared project file.
      </p>
    </div>
  );
}

function Chat(): React.ReactElement {
  const error = useAssistantStore((state) => state.error);
  const messages = useAssistantStore((state) => state.messages);
  const [showSettings, setShowSettings] = useState(false);
  return (
    <>
      <Transcript />
      <ApprovalCard />
      <Composer />
      {error && !messages.some((message) => message.text === error) ? (
        <div className="assistant-error">{error}</div>
      ) : null}
      <div className="assistant-panel-footer">
        <button type="button" onClick={() => setShowSettings(!showSettings)} aria-label="Assistant settings">
          {showSettings ? 'Hide settings' : 'Settings'}
        </button>
        <button type="button" onClick={() => useAssistantStore.getState().clear()} aria-label="Clear the conversation">
          Clear
        </button>
      </div>
      {showSettings ? <SettingsDrawer /> : null}
    </>
  );
}

/** The panel of the assistant (the inspector region). */
export function AssistantPanel(): React.ReactElement {
  const wide = useAssistantStore((state) => state.wide);
  const toggleWide = useAssistantStore((state) => state.toggleWide);
  const settingsLoaded = useAssistantStore((state) => state.settingsLoaded);
  const loadSettings = useAssistantStore((state) => state.loadSettings);
  const hasKey = useAssistantStore((state) => state.hasKey);

  useEffect(() => {
    if (!settingsLoaded) void loadSettings();
  }, [settingsLoaded, loadSettings]);

  if (wide) {
    return (
      <div className="assistant-overlay" role="dialog" aria-label="Bench assistant">
        <div className="assistant-overlay-head">
          <strong>Bench assistant</strong>
          <button type="button" onClick={toggleWide} aria-label="Close the wide assistant">
            Close
          </button>
        </div>
        <div className="assistant-overlay-body">
          <Chat />
        </div>
      </div>
    );
  }

  return (
    <div className="assistant-panel">
      <div className="assistant-panel-head">
        <strong>Bench assistant</strong>
        <div className="assistant-panel-head-actions">
          {!hasKey ? <span className="assistant-badge">no key</span> : null}
          <button type="button" onClick={toggleWide} aria-label="Open the assistant wide">
            Wide
          </button>
        </div>
      </div>
      <Chat />
    </div>
  );
}
