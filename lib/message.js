export function stripMessageMetadata(content) {
  return String(content || '').replace(/^\[Message metadata\][\s\S]*?\[\/Message metadata\]\s*/u, '');
}
