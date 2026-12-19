export function extractdriveid(url: string) {
  const match = url.match(/\/d\/(.+?)(?:\/|\?|$)/);
  return match ? match[1] : null;
}

export function splitUnderscoreSegments(text: string): string[] {
  return text.split('_');
}
