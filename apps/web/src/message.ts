export async function fetchMessage(signal: AbortSignal): Promise<string> {
  const response = await fetch('/api/message', {
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
  });

  if (!response.ok) {
    throw new Error('Message request failed');
  }

  const data: unknown = await response.json();

  if (
    typeof data !== 'object' ||
    data === null ||
    !('message' in data) ||
    typeof data.message !== 'string' ||
    data.message.trim().length === 0
  ) {
    throw new Error('Invalid message response');
  }

  return data.message;
}
