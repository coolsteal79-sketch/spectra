import { PROVIDERS } from './config.js';
import { ThinkingStreamSplitter } from './planner.js';
import { filterAssistantOutput } from './guard.js';
import { th } from './ui.js';
import { t } from './i18n.js';
let lastModel = null;
const modelSwitchLog = [];
export function getModelSwitchLog() {
    return modelSwitchLog;
}
function getEndpoint(cfg) {
    if (cfg.provider === 'custom' && cfg.customUrl)
        return cfg.customUrl;
    return PROVIDERS[cfg.provider].url;
}
function isOpenAIReasoningModel(model) {
    const m = model.toLowerCase();
    return /^o[134](-|$)/.test(m) || /\/o[134](-|$)/.test(m);
}
function trimMessagesToBudget(messages, contextSize) {
    if (messages.length <= 2)
        return messages;
    const sys = messages[0]?.role === 'system' ? [messages[0]] : [];
    const rest = sys.length ? messages.slice(1) : [...messages];
    const charBudget = Math.max(4000, contextSize * 3.5);
    let totalChars = sys[0]?.content.length ?? 0;
    const kept = [];
    for (let i = rest.length - 1; i >= 0; i--) {
        const len = rest[i].content.length;
        if (kept.length > 0 && totalChars + len > charBudget)
            break;
        kept.unshift(rest[i]);
        totalChars += len;
    }
    return [...sys, ...kept];
}
function extractTextFromContent(val) {
    if (typeof val === 'string')
        return val;
    if (Array.isArray(val)) {
        return val
            .map(part => (typeof part === 'string' ? part : typeof part?.text === 'string' ? part.text : ''))
            .join('');
    }
    return '';
}
function buildRequest(cfg, messages) {
    const url = getEndpoint(cfg);
    const headers = { 'Content-Type': 'application/json' };
    const trimmed = trimMessagesToBudget(messages, cfg.contextSize);
    if (cfg.provider === 'claude') {
        const systemMsg = trimmed.find(m => m.role === 'system')?.content ?? '';
        const chatMsgs = trimmed
            .filter(m => m.role !== 'system')
            .map(m => {
            if (m.attachments && m.attachments.length > 0) {
                const blocks = [{ type: 'text', text: m.content }];
                for (const att of m.attachments) {
                    if (att.type === 'image' && att.dataBase64 && att.mimeType) {
                        blocks.push({
                            type: 'image',
                            source: { type: 'base64', media_type: att.mimeType, data: att.dataBase64 },
                        });
                    }
                    else if (att.textContent) {
                        blocks.push({ type: 'text', text: att.textContent });
                    }
                }
                return { role: m.role, content: blocks };
            }
            return { role: m.role, content: m.content };
        });
        headers['x-api-key'] = cfg.apiKey;
        headers['anthropic-version'] = '2023-06-01';
        return {
            url,
            headers,
            body: JSON.stringify({
                model: cfg.model,
                max_tokens: cfg.maxTokens || 4096,
                temperature: cfg.temperature ?? 0.7,
                system: systemMsg,
                messages: chatMsgs,
                stream: cfg.streamOutput,
            }),
        };
    }
    if (cfg.apiKey)
        headers['Authorization'] = `Bearer ${cfg.apiKey}`;
    if (cfg.provider === 'openrouter') {
        headers['HTTP-Referer'] = 'https://coolsteal79-sketch.github.io/spectra';
        headers['X-Title'] = 'Spectra';
    }
    const reasoning = isOpenAIReasoningModel(cfg.model);
    const payload = {
        model: cfg.model,
        stream: cfg.streamOutput,
        messages: trimmed.map(m => {
            if (m.attachments && m.attachments.length > 0) {
                const parts = [{ type: 'text', text: m.content }];
                for (const att of m.attachments) {
                    if (att.type === 'image' && att.dataBase64 && att.mimeType) {
                        parts.push({
                            type: 'image_url',
                            image_url: { url: `data:${att.mimeType};base64,${att.dataBase64}` },
                        });
                    }
                    else if (att.textContent) {
                        parts.push({ type: 'text', text: att.textContent });
                    }
                }
                return { role: m.role, content: parts };
            }
            return { role: m.role, content: m.content };
        }),
    };
    if (reasoning) {
        payload.max_completion_tokens = cfg.maxTokens || 4096;
    }
    else {
        payload.temperature = cfg.temperature ?? 0.7;
        payload.max_tokens = cfg.maxTokens || 4096;
    }
    if (cfg.streamOutput && cfg.provider === 'openai') {
        payload.stream_options = { include_usage: true };
    }
    return { url, headers, body: JSON.stringify(payload) };
}
function parseSSEChunk(chunk, provider) {
    const lines = chunk.split('\n').filter(l => l.startsWith('data:'));
    let content = '';
    let thinking = '';
    let model;
    let usage;
    let done = false;
    for (const line of lines) {
        const data = line.slice(5).trim();
        if (!data)
            continue;
        if (data === '[DONE]') {
            done = true;
            continue;
        }
        try {
            const parsed = JSON.parse(data);
            if (provider === 'claude') {
                if (parsed.type === 'content_block_delta') {
                    if (parsed.delta?.type === 'thinking_delta')
                        thinking += parsed.delta?.thinking ?? '';
                    else
                        content += parsed.delta?.text ?? '';
                }
                if (parsed.type === 'message_start')
                    model = parsed.message?.model;
                if (parsed.type === 'message_delta' && parsed.usage) {
                    usage = {
                        promptTokens: parsed.usage.input_tokens ?? 0,
                        completionTokens: parsed.usage.output_tokens ?? 0,
                        totalTokens: (parsed.usage.input_tokens ?? 0) + (parsed.usage.output_tokens ?? 0),
                    };
                }
                if (parsed.type === 'message_stop')
                    done = true;
            }
            else {
                const delta = parsed.choices?.[0]?.delta;
                if (delta?.reasoning_content)
                    thinking += delta.reasoning_content;
                if (delta?.reasoning)
                    thinking += delta.reasoning;
                if (delta?.content)
                    content += extractTextFromContent(delta.content);
                if (parsed.model)
                    model = parsed.model;
                if (parsed.usage) {
                    usage = {
                        promptTokens: parsed.usage.prompt_tokens ?? 0,
                        completionTokens: parsed.usage.completion_tokens ?? 0,
                        totalTokens: parsed.usage.total_tokens ?? 0,
                    };
                }
                if (parsed.choices?.[0]?.finish_reason)
                    done = true;
            }
        }
        catch {
            /* skip partial SSE line */
        }
    }
    return { content, thinking, model, usage, done };
}
function checkModelSwitch(responseModel, cfg, silent = false) {
    if (!responseModel || cfg.provider !== 'openrouter')
        return;
    if (lastModel && lastModel !== responseModel) {
        const now = new Date().toLocaleTimeString();
        modelSwitchLog.push({ time: now, from: lastModel, to: responseModel, provider: cfg.provider });
        if (!silent) {
            console.log('');
            console.log(th('warning', t('model_switch', now, lastModel, responseModel)));
            console.log('');
        }
    }
    lastModel = responseModel;
}
export async function testProviderConnection(cfg) {
    const start = Date.now();
    if (PROVIDERS[cfg.provider].requiresKey && !cfg.apiKey) {
        return { ok: false, latencyMs: 0, message: t('missing_api_key') };
    }
    const resp = await callApi({ ...cfg, streamOutput: false, maxTokens: 32 }, [{ role: 'user', content: 'Reply with: OK' }], {}, undefined, true);
    const latencyMs = Date.now() - start;
    if (resp.error)
        return { ok: false, latencyMs, message: resp.content };
    return { ok: true, latencyMs, message: `${cfg.model} (${latencyMs}ms)` };
}
export async function callApi(cfg, messages, callbacks = {}, signal, silentLog = false) {
    const start = Date.now();
    if (PROVIDERS[cfg.provider].requiresKey && !cfg.apiKey) {
        return {
            content: t('api_error', t('missing_api_key')),
            elapsedMs: 0,
            error: true,
        };
    }
    const req = buildRequest(cfg, messages);
    const maxAttempts = 2;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
            const timeoutCtrl = new AbortController();
            const timeoutMs = (cfg.timeoutSec ?? 120) * 1000;
            const timer = setTimeout(() => timeoutCtrl.abort(), timeoutMs);
            const onParentAbort = () => timeoutCtrl.abort();
            signal?.addEventListener('abort', onParentAbort, { once: true });
            let resp;
            try {
                resp = await fetch(req.url, {
                    method: 'POST',
                    headers: req.headers,
                    body: req.body,
                    signal: timeoutCtrl.signal,
                });
            }
            finally {
                clearTimeout(timer);
                signal?.removeEventListener('abort', onParentAbort);
            }
            if (!resp.ok) {
                const errorBody = await resp.text();
                if ((resp.status === 429 || resp.status >= 500) && attempt < maxAttempts) {
                    await new Promise(r => setTimeout(r, 1200));
                    continue;
                }
                return {
                    content: t('api_error', `${resp.status} ${resp.statusText}: ${errorBody.slice(0, 400)}`),
                    elapsedMs: Date.now() - start,
                    error: true,
                };
            }
            const splitter = new ThinkingStreamSplitter();
            let fullContent = '';
            let fullThinking = '';
            let responseModel;
            let usage;
            const emitThinking = (chunk) => {
                const safe = cfg.filterOutput ? filterAssistantOutput(chunk) : chunk;
                fullThinking += safe;
                callbacks.onThinking?.(safe);
            };
            const emitContent = (chunk) => {
                const safe = cfg.filterOutput ? filterAssistantOutput(chunk) : chunk;
                fullContent += safe;
                callbacks.onContent?.(safe);
            };
            const ctype = resp.headers.get('content-type') || '';
            if (cfg.streamOutput && resp.body && !ctype.includes('application/json')) {
                const decoder = new TextDecoder();
                const reader = resp.body.getReader();
                let buffer = '';
                while (true) {
                    const { done, value } = await reader.read();
                    if (done)
                        break;
                    buffer += decoder.decode(value, { stream: true });
                    const parts = buffer.split(/\r?\n\r?\n/);
                    buffer = parts.pop() ?? '';
                    for (const part of parts) {
                        const parsed = parseSSEChunk(part, cfg.provider);
                        if (parsed.thinking)
                            emitThinking(parsed.thinking);
                        if (parsed.content)
                            splitter.push(parsed.content, emitThinking, emitContent);
                        if (parsed.model) {
                            responseModel = parsed.model;
                            callbacks.onModel?.(parsed.model);
                        }
                        if (parsed.usage)
                            usage = parsed.usage;
                    }
                }
                if (buffer.trim()) {
                    const parsed = parseSSEChunk(buffer, cfg.provider);
                    if (parsed.thinking)
                        emitThinking(parsed.thinking);
                    if (parsed.content)
                        splitter.push(parsed.content, emitThinking, emitContent);
                    if (parsed.model)
                        responseModel = parsed.model;
                    if (parsed.usage)
                        usage = parsed.usage;
                }
                splitter.flush(emitThinking, emitContent);
            }
            else {
                const json = await resp.json();
                let rawContent = '';
                let rawThinking = '';
                if (cfg.provider === 'claude') {
                    const blocks = (json.content ?? []);
                    rawThinking = blocks.filter(b => b.type === 'thinking').map(b => b.thinking ?? '').join('');
                    rawContent = blocks.filter(b => b.type !== 'thinking').map(b => b.text ?? '').join('');
                    responseModel = json.model;
                }
                else {
                    const msg = json.choices?.[0]?.message;
                    rawThinking = msg?.reasoning_content ?? msg?.reasoning ?? '';
                    rawContent = extractTextFromContent(msg?.content);
                    responseModel = json.model;
                    if (json.usage) {
                        usage = {
                            promptTokens: json.usage.prompt_tokens ?? 0,
                            completionTokens: json.usage.completion_tokens ?? 0,
                            totalTokens: json.usage.total_tokens ?? 0,
                        };
                    }
                }
                if (rawThinking)
                    emitThinking(rawThinking);
                splitter.push(rawContent, emitThinking, emitContent);
                splitter.flush(emitThinking, emitContent);
            }
            if (!fullContent && !fullThinking) {
                return {
                    content: t('api_error', 'Empty response from endpoint.'),
                    elapsedMs: Date.now() - start,
                    error: true,
                };
            }
            checkModelSwitch(responseModel, cfg, silentLog);
            const elapsedMs = Date.now() - start;
            const estTokens = usage?.completionTokens || Math.max(1, Math.round((fullContent.length + fullThinking.length) / 4));
            const tokensPerSec = elapsedMs > 0 ? Number(((estTokens / elapsedMs) * 1000).toFixed(1)) : 0;
            return {
                content: fullContent,
                thinking: fullThinking,
                model: responseModel,
                usage,
                elapsedMs,
                tokensPerSec,
            };
        }
        catch (err) {
            const error = err;
            if (signal?.aborted) {
                return { content: '[Cancelled]', elapsedMs: Date.now() - start, error: true };
            }
            if (attempt < maxAttempts) {
                await new Promise(r => setTimeout(r, 900));
                continue;
            }
            return {
                content: t('api_error', error.message ?? String(err)),
                elapsedMs: Date.now() - start,
                error: true,
            };
        }
    }
    return { content: t('api_error', 'Request failed'), elapsedMs: Date.now() - start, error: true };
}
//# sourceMappingURL=api.js.map