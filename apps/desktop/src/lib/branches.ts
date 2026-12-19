import type { ChatMessageItem } from "../types/domain";

/** OpenAI-compatible role/content message sent to the model. */
export interface ContextMessage {
  role: "user" | "assistant";
  content: string;
}

export interface SiblingBranch {
  node_id: string;
  leaf_id: string;
  index: number;
  count: number;
  is_active: boolean;
  preview: string;
}

export interface BranchFork {
  fork_point: string | null;
  siblings: SiblingBranch[];
}

export interface BranchView {
  active_head: string | null;
  active_path: string[];
  context: ContextMessage[];
  branch_count: number;
  forks: BranchFork[];
}

export type BranchAction = "inspect" | "fork" | "switch";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function newNodeId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const hex = () => Math.floor(Math.random() * 16).toString(16);
  return "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, hex);
}

/**
 * Normalizes persisted messages into a parent-linked tree with UUID ids (required by
 * `sf-core::session`). Legacy linear chats saved before branching get ids remapped and
 * each message linked to the previous one.
 */
export function normalizeMessageTree(messages: ChatMessageItem[]): ChatMessageItem[] {
  const idMap = new Map<string, string>();
  for (const m of messages) {
    idMap.set(m.id, UUID_RE.test(m.id) ? m.id : newNodeId());
  }
  const legacyLinear = messages.every((m) => m.parentId === undefined);
  return messages.map((m, i) => {
    const parentId = legacyLinear
      ? i > 0
        ? idMap.get(messages[i - 1].id) ?? null
        : null
      : m.parentId
        ? idMap.get(m.parentId) ?? m.parentId
        : null;
    return { ...m, id: idMap.get(m.id) ?? m.id, parentId, streaming: false };
  });
}

function orderedChildren(messages: ChatMessageItem[], parentId: string | null): ChatMessageItem[] {
  return messages
    .map((m, order) => ({ m, order }))
    .filter(({ m }) => (m.parentId ?? null) === parentId)
    .sort((a, b) => (a.m.createdAtMs ?? 0) - (b.m.createdAtMs ?? 0) || a.order - b.order)
    .map(({ m }) => m);
}

function latestLeafFrom(messages: ChatMessageItem[], nodeId: string): string {
  let cursor = nodeId;
  const seen = new Set<string>();
  while (!seen.has(cursor)) {
    seen.add(cursor);
    const kids = orderedChildren(messages, cursor);
    if (kids.length === 0) break;
    cursor = kids[kids.length - 1].id;
  }
  return cursor;
}

/** Local mirror of `sf_core::session` branch resolution, used when the backend is unreachable. */
export function resolveBranchesLocally(
  messages: ChatMessageItem[],
  activeHead: string | null,
  action: BranchAction = "inspect",
  nodeId?: string
): BranchView {
  const byId = new Map(messages.map((m) => [m.id, m]));
  let head = activeHead && byId.has(activeHead) ? activeHead : null;
  if (action === "fork" && nodeId && byId.has(nodeId)) head = nodeId;
  if (action === "switch" && nodeId && byId.has(nodeId)) head = latestLeafFrom(messages, nodeId);

  const path: ChatMessageItem[] = [];
  const seen = new Set<string>();
  let cursor = head;
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor);
    const node = byId.get(cursor);
    if (!node) break;
    path.push(node);
    cursor = node.parentId ?? null;
  }
  path.reverse();

  const activeIds = new Set(path.map((m) => m.id));
  const forkPoints: (string | null)[] = [];
  for (const node of path) {
    const p = node.parentId ?? null;
    if (!forkPoints.includes(p)) forkPoints.push(p);
  }
  if (head && orderedChildren(messages, head).length > 0 && !forkPoints.includes(head)) {
    forkPoints.push(head);
  }
  const forks: BranchFork[] = [];
  for (const fp of forkPoints) {
    const kids = orderedChildren(messages, fp);
    const pending = fp !== null && fp === head;
    if (kids.length > 1 || (pending && kids.length > 0)) {
      forks.push({
        fork_point: fp,
        siblings: kids.map((k, i) => ({
          node_id: k.id,
          leaf_id: latestLeafFrom(messages, k.id),
          index: i + 1,
          count: kids.length,
          is_active: activeIds.has(k.id),
          preview: k.content.slice(0, 72),
        })),
      });
    }
  }
  const parents = new Set(messages.map((m) => m.parentId).filter((p): p is string => Boolean(p)));
  return {
    active_head: head,
    active_path: path.map((m) => m.id),
    context: path.map((m) => ({ role: m.role, content: m.content })),
    branch_count: messages.filter((m) => !parents.has(m.id)).length,
    forks,
  };
}

/** Messages on the active branch in root-to-head order. */
export function activeBranchMessages(
  messages: ChatMessageItem[],
  activeHead: string | null | undefined
): ChatMessageItem[] {
  if (messages.length === 0) return [];
  const head = activeHead ?? messages[messages.length - 1].id;
  const view = resolveBranchesLocally(messages, head);
  const byId = new Map(messages.map((m) => [m.id, m]));
  return view.active_path.map((id) => byId.get(id)).filter((m): m is ChatMessageItem => Boolean(m));
}

/**
 * Sanitizes a session's messages and activeHeadId before writing to localStorage or after hydrating:
 * 1. Strips empty streaming placeholder messages (streaming && !content).
 * 2. Walks activeHeadId back through parentId to the nearest surviving ancestor on the SAME branch
 *    so reload never jumps to a different sibling branch.
 * 3. Clears streaming=false on any surviving partially-streamed message so its action bar is never
 *    permanently locked out after reload.
 */
export function sanitizeMessagesForStorage(
  messages: ChatMessageItem[],
  activeHeadId: string | null | undefined
): { messages: ChatMessageItem[]; activeHeadId: string | null } {
  const byId = new Map(messages.map((m) => [m.id, m]));
  const droppedIds = new Set<string>();
  const kept: ChatMessageItem[] = [];

  for (const m of messages) {
    if (m.streaming && !m.content.trim()) {
      droppedIds.add(m.id);
      continue;
    }
    kept.push(m.streaming ? { ...m, streaming: false } : m);
  }

  const keptIds = new Set(kept.map((m) => m.id));
  let resolvedHead: string | null = activeHeadId ?? null;

  if (resolvedHead && !keptIds.has(resolvedHead)) {
    const seen = new Set<string>();
    let cursor: string | null | undefined = resolvedHead;
    let found: string | null = null;
    while (cursor && !seen.has(cursor)) {
      seen.add(cursor);
      const node = byId.get(cursor);
      if (!node) break;
      const parent = node.parentId ?? null;
      if (parent && keptIds.has(parent)) {
        found = parent;
        break;
      }
      cursor = parent;
    }
    resolvedHead = found ?? (kept.length > 0 ? kept[kept.length - 1].id : null);
  }

  // Re-parent any child whose direct parent was stripped as an empty placeholder
  const finalMessages =
    droppedIds.size === 0
      ? kept
      : kept.map((m) => {
          if (!m.parentId || !droppedIds.has(m.parentId)) return m;
          let cursor: string | null | undefined = m.parentId;
          const seen = new Set<string>();
          while (cursor && droppedIds.has(cursor) && !seen.has(cursor)) {
            seen.add(cursor);
            cursor = byId.get(cursor)?.parentId ?? null;
          }
          return { ...m, parentId: cursor && keptIds.has(cursor) ? cursor : null };
        });

  return {
    messages: finalMessages,
    activeHeadId: resolvedHead,
  };
}
