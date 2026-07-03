const defaultHeaders = {
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Origin': '*',
  'Content-Type': 'application/json',
};

const json = (statusCode, body) => ({
  statusCode,
  headers: defaultHeaders,
  body: JSON.stringify(body),
});

const getGatewayConfig = () => {
  const baseUrl = process.env.OPENAI_BASE_URL || process.env.NETLIFY_AI_GATEWAY_BASE_URL;
  const apiKey = process.env.OPENAI_API_KEY || process.env.NETLIFY_AI_GATEWAY_KEY;

  return {
    apiKey,
    chatCompletionsUrl: baseUrl ? `${baseUrl.replace(/\/$/, '')}/chat/completions` : null,
  };
};

export const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: defaultHeaders, body: '' };
  }

  const gateway = getGatewayConfig();

  if (event.httpMethod === 'GET') {
    return json(200, {
      available: Boolean(gateway.chatCompletionsUrl && gateway.apiKey),
      endpoint: '/gateway',
      methods: ['POST'],
    });
  }

  if (event.httpMethod !== 'POST') {
    return json(405, { error: 'Method not allowed' });
  }

  if (!gateway.chatCompletionsUrl || !gateway.apiKey) {
    return json(503, {
      error: 'Netlify AI Gateway is not available in this environment.',
    });
  }

  let payload;

  try {
    payload = event.body ? JSON.parse(event.body) : {};
  } catch {
    return json(400, { error: 'Request body must be valid JSON.' });
  }

  const input = payload.input || payload.prompt || payload.message;
  const messages = Array.isArray(payload.messages)
    ? payload.messages
    : input
      ? [{ role: 'user', content: String(input) }]
      : null;

  if (!messages) {
    return json(400, { error: 'Provide messages, input, prompt, or message.' });
  }

  try {
    const gatewayResponse = await fetch(gateway.chatCompletionsUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${gateway.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: payload.model || 'gpt-5.2',
        messages,
      }),
    });
    const responseText = await gatewayResponse.text();
    const response = responseText ? JSON.parse(responseText) : {};

    if (!gatewayResponse.ok) {
      return json(gatewayResponse.status, {
        error: 'Gateway request failed.',
        message: response.error?.message || response.message || 'Unknown gateway error',
      });
    }

    return json(200, {
      output: response.choices?.[0]?.message?.content || '',
      response,
    });
  } catch (error) {
    return json(502, {
      error: 'Gateway request failed.',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
};
