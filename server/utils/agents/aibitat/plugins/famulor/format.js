/** Formatting helpers that keep tool output short and free of secrets. */

function page(result) {
  const data = Array.isArray(result?.data) ? result.data : [];
  const total = result?.meta?.pagination?.total;
  return { data, total: typeof total === "number" ? total : data.length };
}

function one(result) {
  return result && typeof result === "object" && "data" in result
    ? result.data
    : result;
}

function transcriptText(transcript) {
  if (!transcript) return "";
  if (typeof transcript === "string") return transcript;
  const items = Array.isArray(transcript) ? transcript : transcript.items;
  if (!Array.isArray(items)) return "";
  return items
    .filter((i) => i && (i.type === undefined || i.type === "message"))
    .map(
      (i) =>
        `${i.role ?? "unknown"}: ${typeof i.content === "string" ? i.content : Array.isArray(i.content) ? i.content.join(" ") : i.text ?? ""}`
    )
    .join("\n");
}

function truncate(text, max = 6000) {
  const s = String(text ?? "");
  return s.length > max ? `${s.slice(0, max)}\n… (truncated)` : s;
}

function assistantLine(a, i) {
  return `${i + 1}. ${a.name ?? "(unnamed)"} (ID: ${a.id}, ${a.is_active === false ? "inactive" : "active"}${a.primary_language ? `, ${a.primary_language}` : ""})`;
}

function phoneLine(p, i) {
  return `${i + 1}. ${p.phone_number ?? p.number ?? "?"} (ID: ${p.id}${p.status ? `, ${p.status}` : ""}${p.assistant_id ? `, assistant ${p.assistant_id}` : ""})`;
}

function callLine(c, i) {
  const parts = [
    c.direction,
    c.status,
    c.duration_sec != null ? `${c.duration_sec}s` : null,
    c.created_at ?? c.started_at,
    c.sentiment ? `sentiment ${c.sentiment}` : null,
  ].filter(Boolean);
  const summary = c.summary
    ? ` – ${truncate(String(c.summary).replace(/\s+/g, " "), 200)}`
    : "";
  return `${i + 1}. Call ${c.id} [${parts.join(", ")}]${summary}`;
}

function campaignLine(c, i) {
  return `${i + 1}. ${c.name ?? "(unnamed)"} (ID: ${c.id}, ${c.status ?? "?"}${c.assistant_id ? `, assistant ${c.assistant_id}` : ""})`;
}

module.exports = {
  page,
  one,
  transcriptText,
  truncate,
  assistantLine,
  phoneLine,
  callLine,
  campaignLine,
};
