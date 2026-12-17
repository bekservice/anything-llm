const { SystemSettings } = require("../../../../../models/systemSettings");
const { safeJsonParse } = require("../../../../http");

const DEFAULT_BASE_URL = "https://app.famulor.io/api/v1";
const REQUEST_TIMEOUT_MS = 30_000;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// E.164 with ASCII digits only.
const E164_RE = /^\+[1-9][0-9]{6,14}$/;

const CALL_STATUSES = [
  "queued",
  "ringing",
  "in_progress",
  "completed",
  "failed",
  "no_answer",
  "busy",
];
const CALL_DIRECTIONS = ["inbound", "outbound", "web"];
const CAMPAIGN_STATUSES = [
  "draft",
  "running",
  "paused",
  "completed",
  "archived",
];

class FamulorError extends Error {
  constructor(message, { status = null, code = null } = {}) {
    super(message);
    this.name = "FamulorError";
    this.status = status;
    this.code = code;
  }
}

function isUuid(value) {
  return typeof value === "string" && UUID_RE.test(value.trim());
}

function isE164(value) {
  return typeof value === "string" && E164_RE.test(value.trim());
}

/**
 * Normalizes an optional white-label base URL. Only HTTPS origins are accepted,
 * without credentials, path (other than /api/v1), query or fragment.
 * @param {string|undefined|null} value
 * @returns {string}
 */
function normalizeBaseUrl(value) {
  if (value === undefined || value === null || String(value).trim() === "")
    return DEFAULT_BASE_URL;
  let url;
  try {
    url = new URL(String(value).trim());
  } catch {
    throw new FamulorError("Famulor base URL is not a valid URL.");
  }
  if (url.protocol !== "https:")
    throw new FamulorError("Famulor base URL must use HTTPS.");
  if (url.username || url.password || url.search || url.hash)
    throw new FamulorError(
      "Famulor base URL must not contain credentials, query or fragment."
    );
  const path = url.pathname.replace(/\/+$/, "");
  if (path !== "" && path !== "/api/v1")
    throw new FamulorError(
      "Famulor base URL must be an origin or end in /api/v1."
    );
  return `${url.origin}/api/v1`;
}

function clampLimit(value, fallback = 10, max = 50) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(Math.trunc(n), 1), max);
}

/**
 * Keeps only scalar per-call variables (strings, numbers, booleans) with valid names.
 * @param {object|undefined} variables
 * @returns {object|undefined}
 */
function sanitizeVariables(variables) {
  if (variables === undefined || variables === null) return undefined;
  if (typeof variables !== "object" || Array.isArray(variables))
    throw new FamulorError("variables must be an object of key/value pairs.");
  const out = {};
  for (const [key, value] of Object.entries(variables)) {
    if (
      !/^[a-z][a-z0-9_]{0,63}$/.test(key) ||
      ["constructor", "prototype", "__proto__"].includes(key)
    )
      throw new FamulorError(
        `Invalid variable name "${key}". Use lowercase letters, digits and underscores, starting with a letter.`
      );
    if (!["string", "number", "boolean"].includes(typeof value))
      throw new FamulorError(
        `Variable "${key}" must be a string, number or boolean.`
      );
    if (typeof value === "string" && value.length > 2000)
      throw new FamulorError(
        `Variable "${key}" is longer than 2000 characters.`
      );
    out[key] = value;
  }
  return out;
}

/**
 * Famulor API v1 client for the AnythingLLM agent skill.
 * Auth: Authorization: Bearer fam_… (workspace API key).
 */
class FamulorClient {
  constructor({ apiKey, baseUrl, fetchImpl = globalThis.fetch } = {}) {
    this.apiKey = apiKey;
    this.baseUrl = normalizeBaseUrl(baseUrl);
    this.fetch = fetchImpl;
  }

  /** Reads the stored config ({ apiKey, baseUrl }). */
  static async getConfig() {
    const raw = await SystemSettings.getValueOrFallback(
      { label: "famulor_agent_config" },
      "{}"
    );
    return safeJsonParse(raw, {});
  }

  /** True when an API key is stored. */
  static async isToolAvailable() {
    const config = await FamulorClient.getConfig();
    return typeof config.apiKey === "string" && config.apiKey.trim() !== "";
  }

  /** Builds a client from system settings. */
  static async fromSettings(fetchImpl) {
    const config = await FamulorClient.getConfig();
    if (!config.apiKey || !String(config.apiKey).trim())
      throw new FamulorError(
        "Famulor is not configured. Add a Famulor workspace API key in Settings → Agent Skills → Famulor."
      );
    return new FamulorClient({
      apiKey: String(config.apiKey).trim(),
      baseUrl: config.baseUrl,
      ...(fetchImpl ? { fetchImpl } : {}),
    });
  }

  #redact(text) {
    let out = String(text ?? "");
    if (this.apiKey) out = out.split(this.apiKey).join("[redacted]");
    return out.replace(/fam_[A-Za-z0-9_-]+/g, "fam_[redacted]");
  }

  /**
   * Sends a request to the Famulor API. Write requests are never retried.
   * @returns {Promise<any>} parsed JSON body
   */
  async request(method, path, { query = {}, body } = {}) {
    const url = new URL(this.baseUrl + path);
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== "")
        url.searchParams.set(k, String(v));
    }
    let response;
    try {
      response = await this.fetch(url.toString(), {
        method,
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          Accept: "application/json",
          ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        redirect: "error",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (e) {
      throw new FamulorError(
        `Could not reach Famulor: ${this.#redact(e?.message || e)}`
      );
    }

    const text = await response.text();
    let json = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }
    if (!response.ok) {
      const detail =
        json?.error?.message ||
        json?.message ||
        json?.error ||
        response.statusText;
      const code = json?.error?.code || json?.code || null;
      throw new FamulorError(
        this.#redact(
          `Famulor API error ${response.status}: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`
        ),
        { status: response.status, code }
      );
    }
    return json;
  }

  listAssistants({ limit = 20 } = {}) {
    return this.request("GET", "/assistants", {
      query: { limit: clampLimit(limit, 20) },
    });
  }

  listPhoneNumbers({ limit = 20 } = {}) {
    return this.request("GET", "/phone-numbers", {
      query: { limit: clampLimit(limit, 20) },
    });
  }

  listCalls({
    limit = 10,
    assistant_id,
    campaign_id,
    status,
    direction,
    q,
  } = {}) {
    if (assistant_id && !isUuid(assistant_id))
      throw new FamulorError("assistant_id must be a UUID.");
    if (campaign_id && !isUuid(campaign_id))
      throw new FamulorError("campaign_id must be a UUID.");
    if (status && !CALL_STATUSES.includes(status))
      throw new FamulorError(
        `status must be one of: ${CALL_STATUSES.join(", ")}.`
      );
    if (direction && !CALL_DIRECTIONS.includes(direction))
      throw new FamulorError(
        `direction must be one of: ${CALL_DIRECTIONS.join(", ")}.`
      );
    return this.request("GET", "/calls", {
      query: {
        limit: clampLimit(limit),
        assistant_id,
        campaign_id,
        status,
        direction,
        q,
      },
    });
  }

  getCall(callId) {
    if (!isUuid(callId)) throw new FamulorError("call_id must be a UUID.");
    return this.request("GET", `/calls/${encodeURIComponent(callId.trim())}`);
  }

  listCampaigns({ limit = 20, status } = {}) {
    if (status && !CAMPAIGN_STATUSES.includes(status))
      throw new FamulorError(
        `status must be one of: ${CAMPAIGN_STATUSES.join(", ")}.`
      );
    return this.request("GET", "/campaigns", {
      query: { limit: clampLimit(limit, 20), status },
    });
  }

  /** Starts an outbound call (billable). Sent once, never retried. */
  makeCall({ assistant_id, to_number, variables, phone_number_id }) {
    if (!isUuid(assistant_id))
      throw new FamulorError("assistant_id must be a UUID.");
    if (!isE164(to_number))
      throw new FamulorError(
        "to_number must be in E.164 format, e.g. +4930123456."
      );
    if (phone_number_id && !isUuid(phone_number_id))
      throw new FamulorError("phone_number_id must be a UUID.");
    const vars = sanitizeVariables(variables);
    return this.request("POST", "/calls", {
      body: {
        assistant_id: assistant_id.trim(),
        to_number: to_number.trim(),
        ...(phone_number_id ? { phone_number_id: phone_number_id.trim() } : {}),
        ...(vars && Object.keys(vars).length ? { variables: vars } : {}),
      },
    });
  }

  /** Adds one lead to a campaign. Sent once, never retried. */
  addLeadToCampaign({ campaign_id, phone, name, email, custom_fields }) {
    if (!isUuid(campaign_id))
      throw new FamulorError("campaign_id must be a UUID.");
    if (!isE164(phone))
      throw new FamulorError(
        "phone must be in E.164 format, e.g. +4915123456789."
      );
    if (custom_fields !== undefined && custom_fields !== null) {
      if (typeof custom_fields !== "object" || Array.isArray(custom_fields))
        throw new FamulorError(
          "custom_fields must be an object of key/value pairs."
        );
    }
    return this.request(
      "POST",
      `/campaigns/${encodeURIComponent(campaign_id.trim())}/leads`,
      {
        body: {
          phone: phone.trim(),
          ...(name ? { name: String(name) } : {}),
          ...(email ? { email: String(email) } : {}),
          ...(custom_fields && Object.keys(custom_fields).length
            ? { custom_fields }
            : {}),
        },
      }
    );
  }

  /** Checks the key with a read-only request. */
  async checkConnection() {
    await this.request("GET", "/assistants", { query: { limit: 1 } });
    return true;
  }
}

module.exports = {
  FamulorClient,
  FamulorError,
  normalizeBaseUrl,
  isUuid,
  isE164,
  clampLimit,
  sanitizeVariables,
  DEFAULT_BASE_URL,
  CALL_STATUSES,
  CALL_DIRECTIONS,
  CAMPAIGN_STATUSES,
};
