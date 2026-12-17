process.env.NODE_ENV = "test";

jest.mock("../../../../models/systemSettings", () => ({
  SystemSettings: {
    getValueOrFallback: jest.fn(),
    get: jest.fn(),
  },
}));

const { SystemSettings } = require("../../../../models/systemSettings");
const {
  FamulorClient,
  FamulorError,
  normalizeBaseUrl,
  isE164,
  clampLimit,
  sanitizeVariables,
  DEFAULT_BASE_URL,
} = require("../../../../utils/agents/aibitat/plugins/famulor/lib");
const { famulorAgent } = require("../../../../utils/agents/aibitat/plugins/famulor/index.js");
const fmt = require("../../../../utils/agents/aibitat/plugins/famulor/format.js");

const KEY = "fam_test_secret_key_123";
const UUID_A = "a1b2c3d4-0000-4000-8000-000000000001";
const UUID_C = "ca1b2c3d-0000-4000-8000-000000000030";
const UUID_CALL = "c1b2c3d4-0000-4000-8000-000000000010";

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: "",
    text: async () => (body === undefined ? "" : JSON.stringify(body)),
  };
}

function mockFetch(...responses) {
  const fn = jest.fn();
  for (const r of responses) fn.mockResolvedValueOnce(r);
  return fn;
}

function setConfig(config) {
  SystemSettings.getValueOrFallback.mockResolvedValue(JSON.stringify(config));
}

/** Minimal aibitat stand-in that captures registered functions. */
function fakeAibitat({ approval } = {}) {
  const functions = {};
  const aibitat = {
    functions,
    introspect: jest.fn(),
    handlerProps: { log: jest.fn() },
    function(def) {
      functions[def.name] = def;
    },
  };
  if (approval !== undefined)
    aibitat.requestToolApproval = jest.fn().mockResolvedValue(approval);
  for (const sub of famulorAgent.plugin) sub.plugin().setup(aibitat);
  return aibitat;
}

async function callTool(aibitat, name, args = {}) {
  const def = aibitat.functions[name];
  return def.handler.call({ super: aibitat, caller: "agent", name }, args);
}

beforeEach(() => {
  jest.clearAllMocks();
  setConfig({ apiKey: KEY });
});

afterEach(() => {
  delete global.fetch;
});

describe("famulor helpers", () => {
  it("normalizes base URLs and rejects unsafe ones", () => {
    expect(normalizeBaseUrl(undefined)).toBe(DEFAULT_BASE_URL);
    expect(normalizeBaseUrl("")).toBe(DEFAULT_BASE_URL);
    expect(normalizeBaseUrl("https://voice.example.com")).toBe(
      "https://voice.example.com/api/v1"
    );
    expect(normalizeBaseUrl("https://voice.example.com/api/v1/")).toBe(
      "https://voice.example.com/api/v1"
    );
    expect(() => normalizeBaseUrl("http://voice.example.com")).toThrow(FamulorError);
    expect(() => normalizeBaseUrl("https://user:pw@voice.example.com")).toThrow(FamulorError);
    expect(() => normalizeBaseUrl("https://voice.example.com/other")).toThrow(FamulorError);
    expect(() => normalizeBaseUrl("not a url")).toThrow(FamulorError);
  });

  it("accepts only ASCII E.164 numbers", () => {
    expect(isE164("+4930123456")).toBe(true);
    expect(isE164("4930123456")).toBe(false);
    expect(isE164("+٤٩٣٠١٢٣٤٥٦")).toBe(false);
    expect(isE164("+0123456789")).toBe(false);
  });

  it("clamps limits", () => {
    expect(clampLimit(undefined)).toBe(10);
    expect(clampLimit(0)).toBe(1);
    expect(clampLimit(500)).toBe(50);
    expect(clampLimit("7")).toBe(7);
  });

  it("validates variables", () => {
    expect(sanitizeVariables({ customer_name: "Anna", n: 2, ok: true })).toEqual({
      customer_name: "Anna",
      n: 2,
      ok: true,
    });
    expect(() => sanitizeVariables({ "Bad Name": "x" })).toThrow(FamulorError);
    expect(() => sanitizeVariables({ nested: { a: 1 } })).toThrow(FamulorError);
    expect(() => sanitizeVariables(["a"])).toThrow(FamulorError);
  });

  it("formats transcripts from item lists", () => {
    expect(
      fmt.transcriptText({
        items: [
          { type: "message", role: "assistant", content: "Hallo" },
          { type: "tool_call", name: "x" },
          { type: "message", role: "user", content: "Hi" },
        ],
      })
    ).toBe("assistant: Hallo\nuser: Hi");
  });
});

describe("FamulorClient requests", () => {
  it("sends the bearer key and builds query strings", async () => {
    const fetchImpl = mockFetch(jsonResponse(200, { data: [], meta: {} }));
    const client = new FamulorClient({ apiKey: KEY, fetchImpl });
    await client.listCalls({ limit: 5, status: "failed", direction: "inbound" });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(
      "https://app.famulor.io/api/v1/calls?limit=5&status=failed&direction=inbound"
    );
    expect(init.method).toBe("GET");
    expect(init.headers.Authorization).toBe(`Bearer ${KEY}`);
    expect(init.redirect).toBe("error");
  });

  it("reads the key and base URL from system settings", async () => {
    setConfig({ apiKey: KEY, baseUrl: "https://voice.example.com" });
    const fetchImpl = mockFetch(jsonResponse(200, { data: [] }));
    const client = await FamulorClient.fromSettings(fetchImpl);
    await client.listAssistants();
    expect(fetchImpl.mock.calls[0][0]).toBe(
      "https://voice.example.com/api/v1/assistants?limit=20"
    );
  });

  it("fails clearly when no key is configured", async () => {
    setConfig({});
    await expect(FamulorClient.fromSettings()).rejects.toThrow(/not configured/);
    expect(await FamulorClient.isToolAvailable()).toBe(false);
    setConfig({ apiKey: KEY });
    expect(await FamulorClient.isToolAvailable()).toBe(true);
  });

  it("rejects invalid filters before any request", async () => {
    const fetchImpl = mockFetch();
    const client = new FamulorClient({ apiKey: KEY, fetchImpl });
    expect(() => client.listCalls({ status: "done" })).toThrow(/status/);
    expect(() => client.listCalls({ assistant_id: "123" })).toThrow(/UUID/);
    expect(() => client.getCall("../me")).toThrow(/UUID/);
    expect(() => client.listCampaigns({ status: "x" })).toThrow(/status/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("reports API errors without leaking the key", async () => {
    const fetchImpl = mockFetch(
      jsonResponse(401, { message: `invalid key ${KEY}` })
    );
    const client = new FamulorClient({ apiKey: KEY, fetchImpl });
    const err = await client.listAssistants().catch((e) => e);
    expect(err).toBeInstanceOf(FamulorError);
    expect(err.status).toBe(401);
    expect(err.message).not.toContain(KEY);
    expect(err.message).toContain("401");
  });

  it("starts a call with one POST and the expected body", async () => {
    const fetchImpl = mockFetch(jsonResponse(200, { data: { id: UUID_CALL } }));
    const client = new FamulorClient({ apiKey: KEY, fetchImpl });
    await client.makeCall({
      assistant_id: UUID_A,
      to_number: "+4930123456",
      variables: { customer_name: "Anna" },
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://app.famulor.io/api/v1/calls");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({
      assistant_id: UUID_A,
      to_number: "+4930123456",
      variables: { customer_name: "Anna" },
    });
  });

  it("does not retry a failed write", async () => {
    const fetchImpl = mockFetch(jsonResponse(500, { message: "boom" }));
    const client = new FamulorClient({ apiKey: KEY, fetchImpl });
    await expect(
      client.makeCall({ assistant_id: UUID_A, to_number: "+4930123456" })
    ).rejects.toThrow(/500/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("validates call inputs before sending", async () => {
    const fetchImpl = mockFetch();
    const client = new FamulorClient({ apiKey: KEY, fetchImpl });
    expect(() =>
      client.makeCall({ assistant_id: "nope", to_number: "+4930123456" })
    ).toThrow(/assistant_id/);
    expect(() =>
      client.makeCall({ assistant_id: UUID_A, to_number: "030 123456" })
    ).toThrow(/E.164/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("adds a lead to a campaign", async () => {
    const fetchImpl = mockFetch(jsonResponse(200, { data: { id: "lead-1" } }));
    const client = new FamulorClient({ apiKey: KEY, fetchImpl });
    await client.addLeadToCampaign({
      campaign_id: UUID_C,
      phone: "+4915123456789",
      name: "Anna",
    });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(`https://app.famulor.io/api/v1/campaigns/${UUID_C}/leads`);
    expect(JSON.parse(init.body)).toEqual({ phone: "+4915123456789", name: "Anna" });
  });
});

describe("famulor agent plugin", () => {
  it("registers seven tools", () => {
    expect(famulorAgent.name).toBe("famulor-agent");
    const a = fakeAibitat();
    expect(Object.keys(a.functions)).toEqual([
      "famulor-list-assistants",
      "famulor-list-phone-numbers",
      "famulor-list-calls",
      "famulor-get-call",
      "famulor-list-campaigns",
      "famulor-make-call",
      "famulor-add-lead-to-campaign",
    ]);
  });

  it("lists assistants", async () => {
    global.fetch = mockFetch(
      jsonResponse(200, {
        data: [{ id: UUID_A, name: "Support", is_active: true }],
        meta: { pagination: { total: 1 } },
      })
    );
    const out = await callTool(fakeAibitat(), "famulor-list-assistants");
    expect(out).toContain("Support");
    expect(out).toContain(UUID_A);
  });

  it("reads a call with transcript", async () => {
    global.fetch = mockFetch(
      jsonResponse(200, {
        data: {
          id: UUID_CALL,
          status: "completed",
          duration_sec: 42,
          summary: "Customer asked about opening hours.",
          transcript: {
            items: [{ type: "message", role: "user", content: "When are you open?" }],
          },
        },
      })
    );
    const out = await callTool(fakeAibitat(), "famulor-get-call", { call_id: UUID_CALL });
    expect(out).toContain("Status: completed");
    expect(out).toContain("opening hours");
    expect(out).toContain("user: When are you open?");
  });

  it("returns errors as text without the key", async () => {
    global.fetch = mockFetch(jsonResponse(403, { message: `forbidden ${KEY}` }));
    const out = await callTool(fakeAibitat(), "famulor-list-campaigns");
    expect(out).toMatch(/^Error in famulor-list-campaigns/);
    expect(out).not.toContain(KEY);
  });

  it("asks for approval before placing a call and sends nothing when rejected", async () => {
    global.fetch = mockFetch();
    const a = fakeAibitat({ approval: { approved: false, message: "No thanks" } });
    const out = await callTool(a, "famulor-make-call", {
      assistant_id: UUID_A,
      to_number: "+4930123456",
    });
    expect(a.requestToolApproval).toHaveBeenCalledTimes(1);
    expect(out).toBe("No thanks");
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("places the call once after approval", async () => {
    global.fetch = mockFetch(
      jsonResponse(200, { data: { id: UUID_CALL, status: "queued" } })
    );
    const a = fakeAibitat({ approval: { approved: true } });
    const out = await callTool(a, "famulor-make-call", {
      assistant_id: UUID_A,
      to_number: "+4930123456",
    });
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(out).toContain(UUID_CALL);
  });

  it("does not ask for approval when the call input is invalid", async () => {
    global.fetch = mockFetch();
    const a = fakeAibitat({ approval: { approved: true } });
    const out = await callTool(a, "famulor-make-call", {
      assistant_id: UUID_A,
      to_number: "12345",
    });
    expect(out).toMatch(/E.164/);
    expect(a.requestToolApproval).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("asks for approval before adding a lead", async () => {
    global.fetch = mockFetch(jsonResponse(200, { data: { id: "lead-1" } }));
    const rejected = fakeAibitat({ approval: { approved: false } });
    const out1 = await callTool(rejected, "famulor-add-lead-to-campaign", {
      campaign_id: UUID_C,
      phone: "+4915123456789",
    });
    expect(out1).toMatch(/not approved/);
    expect(global.fetch).not.toHaveBeenCalled();

    const approved = fakeAibitat({ approval: { approved: true } });
    const out2 = await callTool(approved, "famulor-add-lead-to-campaign", {
      campaign_id: UUID_C,
      phone: "+4915123456789",
    });
    expect(out2).toContain("lead-1");
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
});
