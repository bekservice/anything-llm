const { FamulorClient } = require("./lib.js");
const fmt = require("./format.js");

const SCHEMA = "http://json-schema.org/draft-07/schema#";

/**
 * Runs a tool body with uniform logging and error handling.
 * Errors are returned as text so the agent can react; API keys are never included.
 */
async function run(ctx, toolName, fn) {
  try {
    ctx.super.handlerProps?.log?.(`Using the ${toolName} tool.`);
    const client = await FamulorClient.fromSettings();
    return await fn(client);
  } catch (e) {
    ctx.super.introspect?.(`${ctx.caller}: ${toolName} failed - ${e.message}`);
    return `Error in ${toolName}: ${e.message}`;
  }
}

/**
 * Asks the user to approve a write action when the runtime supports approvals.
 * Returns null when approved, or a message when rejected.
 */
async function requireApproval(ctx, payload, description) {
  if (typeof ctx.super.requestToolApproval !== "function") return null;
  const approval = await ctx.super.requestToolApproval({
    skillName: ctx.name,
    payload,
    description,
  });
  if (approval?.approved) return null;
  ctx.super.introspect?.(
    `${ctx.caller}: User rejected the ${ctx.name} request.`
  );
  return (
    approval?.message ||
    `The ${ctx.name} request was not approved. Nothing was sent.`
  );
}

const limitProp = (def, max = 50) => ({
  type: "number",
  description: `Optional maximum number of results (1-${max}). Defaults to ${def}.`,
  default: def,
});

const FamulorListAssistants = {
  name: "famulor-list-assistants",
  plugin: function () {
    return {
      name: "famulor-list-assistants",
      setup(aibitat) {
        aibitat.function({
          super: aibitat,
          name: this.name,
          description:
            "List the Famulor AI voice assistants in the workspace. Returns each assistant's name, ID and whether it is active. Use the ID with the other Famulor tools.",
          examples: [
            {
              prompt: "Which Famulor assistants do I have?",
              call: JSON.stringify({}),
            },
          ],
          parameters: {
            $schema: SCHEMA,
            type: "object",
            properties: { limit: limitProp(20) },
            required: [],
            additionalProperties: false,
          },
          handler: async function ({ limit = 20 } = {}) {
            return run(this, this.name, async (client) => {
              this.super.introspect(
                `${this.caller}: Listing Famulor assistants`
              );
              const { data, total } = fmt.page(
                await client.listAssistants({ limit })
              );
              if (!data.length) return "No Famulor assistants found.";
              return `Found ${total} Famulor assistant(s), showing ${data.length}:\n${data.map(fmt.assistantLine).join("\n")}`;
            });
          },
        });
      },
    };
  },
};

const FamulorListPhoneNumbers = {
  name: "famulor-list-phone-numbers",
  plugin: function () {
    return {
      name: "famulor-list-phone-numbers",
      setup(aibitat) {
        aibitat.function({
          super: aibitat,
          name: this.name,
          description:
            "List the phone numbers in the Famulor workspace, with their IDs and status.",
          examples: [
            {
              prompt: "What phone numbers are in my Famulor account?",
              call: JSON.stringify({}),
            },
          ],
          parameters: {
            $schema: SCHEMA,
            type: "object",
            properties: { limit: limitProp(20) },
            required: [],
            additionalProperties: false,
          },
          handler: async function ({ limit = 20 } = {}) {
            return run(this, this.name, async (client) => {
              this.super.introspect(
                `${this.caller}: Listing Famulor phone numbers`
              );
              const { data, total } = fmt.page(
                await client.listPhoneNumbers({ limit })
              );
              if (!data.length) return "No Famulor phone numbers found.";
              return `Found ${total} Famulor phone number(s), showing ${data.length}:\n${data.map(fmt.phoneLine).join("\n")}`;
            });
          },
        });
      },
    };
  },
};

const FamulorListCalls = {
  name: "famulor-list-calls",
  plugin: function () {
    return {
      name: "famulor-list-calls",
      setup(aibitat) {
        aibitat.function({
          super: aibitat,
          name: this.name,
          description:
            "List recent Famulor phone calls with status, direction, duration and summary. Can filter by assistant, campaign, status, direction or a search text. Use famulor-get-call with a call ID to read the transcript.",
          examples: [
            {
              prompt: "Show my last 5 Famulor calls",
              call: JSON.stringify({ limit: 5 }),
            },
            {
              prompt: "Which Famulor calls failed today?",
              call: JSON.stringify({ status: "failed" }),
            },
          ],
          parameters: {
            $schema: SCHEMA,
            type: "object",
            properties: {
              limit: limitProp(10),
              assistant_id: {
                type: "string",
                description: "Optional assistant ID (UUID).",
              },
              campaign_id: {
                type: "string",
                description: "Optional campaign ID (UUID).",
              },
              status: {
                type: "string",
                enum: [
                  "queued",
                  "ringing",
                  "in_progress",
                  "completed",
                  "failed",
                  "no_answer",
                  "busy",
                ],
                description: "Optional call status filter.",
              },
              direction: {
                type: "string",
                enum: ["inbound", "outbound", "web"],
                description: "Optional call direction filter.",
              },
              q: {
                type: "string",
                description: "Optional search text, e.g. a phone number.",
              },
            },
            required: [],
            additionalProperties: false,
          },
          handler: async function (args = {}) {
            return run(this, this.name, async (client) => {
              this.super.introspect(`${this.caller}: Listing Famulor calls`);
              const { data, total } = fmt.page(await client.listCalls(args));
              if (!data.length) return "No Famulor calls found.";
              return `Found ${total} Famulor call(s), showing ${data.length}:\n${data.map(fmt.callLine).join("\n")}`;
            });
          },
        });
      },
    };
  },
};

const FamulorGetCall = {
  name: "famulor-get-call",
  plugin: function () {
    return {
      name: "famulor-get-call",
      setup(aibitat) {
        aibitat.function({
          super: aibitat,
          name: this.name,
          description:
            "Get one Famulor call by its ID, including status, duration, summary and transcript.",
          examples: [
            {
              prompt:
                "What was said in Famulor call c1b2c3d4-0000-4000-8000-000000000010?",
              call: JSON.stringify({
                call_id: "c1b2c3d4-0000-4000-8000-000000000010",
              }),
            },
          ],
          parameters: {
            $schema: SCHEMA,
            type: "object",
            properties: {
              call_id: { type: "string", description: "The call ID (UUID)." },
            },
            required: ["call_id"],
            additionalProperties: false,
          },
          handler: async function ({ call_id }) {
            return run(this, this.name, async (client) => {
              this.super.introspect(
                `${this.caller}: Reading Famulor call ${call_id}`
              );
              const c = fmt.one(await client.getCall(call_id)) || {};
              const lines = [
                `Call ${c.id ?? call_id}`,
                `Status: ${c.status ?? "unknown"}${c.direction ? `, direction: ${c.direction}` : ""}`,
                c.duration_sec != null ? `Duration: ${c.duration_sec}s` : null,
                c.started_at ? `Started: ${c.started_at}` : null,
                c.sentiment ? `Sentiment: ${c.sentiment}` : null,
                c.summary ? `Summary: ${c.summary}` : null,
              ].filter(Boolean);
              const transcript = fmt.transcriptText(c.transcript);
              if (transcript)
                lines.push(`Transcript:\n${fmt.truncate(transcript)}`);
              return lines.join("\n");
            });
          },
        });
      },
    };
  },
};

const FamulorListCampaigns = {
  name: "famulor-list-campaigns",
  plugin: function () {
    return {
      name: "famulor-list-campaigns",
      setup(aibitat) {
        aibitat.function({
          super: aibitat,
          name: this.name,
          description:
            "List Famulor outbound call campaigns with their IDs and status. Optionally filter by status.",
          examples: [
            {
              prompt: "Which Famulor campaigns are running?",
              call: JSON.stringify({ status: "running" }),
            },
          ],
          parameters: {
            $schema: SCHEMA,
            type: "object",
            properties: {
              limit: limitProp(20),
              status: {
                type: "string",
                enum: ["draft", "running", "paused", "completed", "archived"],
                description: "Optional campaign status filter.",
              },
            },
            required: [],
            additionalProperties: false,
          },
          handler: async function ({ limit = 20, status } = {}) {
            return run(this, this.name, async (client) => {
              this.super.introspect(
                `${this.caller}: Listing Famulor campaigns`
              );
              const { data, total } = fmt.page(
                await client.listCampaigns({ limit, status })
              );
              if (!data.length) return "No Famulor campaigns found.";
              return `Found ${total} Famulor campaign(s), showing ${data.length}:\n${data.map(fmt.campaignLine).join("\n")}`;
            });
          },
        });
      },
    };
  },
};

const FamulorMakeCall = {
  name: "famulor-make-call",
  plugin: function () {
    return {
      name: "famulor-make-call",
      setup(aibitat) {
        aibitat.function({
          super: aibitat,
          name: this.name,
          description:
            "Start a REAL outbound phone call in which a Famulor AI voice assistant calls the given phone number. This places a billable call. Only use it when the user explicitly asks to call someone. The user is asked to approve before the call is placed.",
          examples: [
            {
              prompt: "Have my support assistant call +4930123456",
              call: JSON.stringify({
                assistant_id: "a1b2c3d4-0000-4000-8000-000000000001",
                to_number: "+4930123456",
              }),
            },
          ],
          parameters: {
            $schema: SCHEMA,
            type: "object",
            properties: {
              assistant_id: {
                type: "string",
                description:
                  "ID (UUID) of the assistant that makes the call. Get it from famulor-list-assistants.",
              },
              to_number: {
                type: "string",
                description:
                  "Number to call in E.164 format, e.g. +4930123456.",
              },
              variables: {
                type: "object",
                description:
                  'Optional per-call values the assistant can use, e.g. {"customer_name": "Anna"}. Strings, numbers and booleans only.',
                additionalProperties: true,
              },
              phone_number_id: {
                type: "string",
                description:
                  "Optional caller ID: ID (UUID) of one of your Famulor phone numbers.",
              },
            },
            required: ["assistant_id", "to_number"],
            additionalProperties: false,
          },
          handler: async function ({
            assistant_id,
            to_number,
            variables,
            phone_number_id,
          } = {}) {
            return run(this, this.name, async (client) => {
              const { isUuid, isE164, sanitizeVariables } = require("./lib.js");
              // Validate before asking for approval so the user never approves an invalid call.
              if (!isUuid(assistant_id))
                return "Error in famulor-make-call: assistant_id must be a UUID.";
              if (!isE164(to_number))
                return "Error in famulor-make-call: to_number must be in E.164 format, e.g. +4930123456.";
              if (phone_number_id && !isUuid(phone_number_id))
                return "Error in famulor-make-call: phone_number_id must be a UUID.";
              try {
                sanitizeVariables(variables);
              } catch (e) {
                return `Error in famulor-make-call: ${e.message}`;
              }

              const rejected = await requireApproval(
                this,
                {
                  assistant_id,
                  to_number,
                  ...(phone_number_id ? { phone_number_id } : {}),
                  ...(variables ? { variables } : {}),
                },
                `Start a real phone call from Famulor assistant ${assistant_id} to ${to_number}? This places a billable call.`
              );
              if (rejected) return rejected;

              this.super.introspect(
                `${this.caller}: Starting Famulor call to ${to_number}`
              );
              const res =
                fmt.one(
                  await client.makeCall({
                    assistant_id,
                    to_number,
                    variables,
                    phone_number_id,
                  })
                ) || {};
              return `Famulor call started to ${to_number}.${res.id ? ` Call ID: ${res.id}.` : ""}${res.status ? ` Status: ${res.status}.` : ""} Use famulor-get-call to check the result later. If the result is unclear, check famulor-list-calls before trying again, so the person is not called twice.`;
            });
          },
        });
      },
    };
  },
};

const FamulorAddLeadToCampaign = {
  name: "famulor-add-lead-to-campaign",
  plugin: function () {
    return {
      name: "famulor-add-lead-to-campaign",
      setup(aibitat) {
        aibitat.function({
          super: aibitat,
          name: this.name,
          description:
            "Add a contact (lead) to a Famulor outbound call campaign. A running campaign may call this person, so only use it when the user explicitly asks. The user is asked to approve first.",
          examples: [
            {
              prompt: "Add Anna, +4915123456789, to the July campaign",
              call: JSON.stringify({
                campaign_id: "ca1b2c3d-0000-4000-8000-000000000030",
                phone: "+4915123456789",
                name: "Anna",
              }),
            },
          ],
          parameters: {
            $schema: SCHEMA,
            type: "object",
            properties: {
              campaign_id: {
                type: "string",
                description:
                  "Campaign ID (UUID). Get it from famulor-list-campaigns.",
              },
              phone: {
                type: "string",
                description:
                  "Lead phone number in E.164 format, e.g. +4915123456789.",
              },
              name: { type: "string", description: "Optional lead name." },
              email: { type: "string", description: "Optional lead email." },
              custom_fields: {
                type: "object",
                description:
                  "Optional key/value data available to the assistant during the call.",
                additionalProperties: true,
              },
            },
            required: ["campaign_id", "phone"],
            additionalProperties: false,
          },
          handler: async function ({
            campaign_id,
            phone,
            name,
            email,
            custom_fields,
          } = {}) {
            return run(this, this.name, async (client) => {
              const { isUuid, isE164 } = require("./lib.js");
              if (!isUuid(campaign_id))
                return "Error in famulor-add-lead-to-campaign: campaign_id must be a UUID.";
              if (!isE164(phone))
                return "Error in famulor-add-lead-to-campaign: phone must be in E.164 format, e.g. +4915123456789.";

              const rejected = await requireApproval(
                this,
                {
                  campaign_id,
                  phone,
                  ...(name ? { name } : {}),
                  ...(email ? { email } : {}),
                },
                `Add ${name ? `${name} (${phone})` : phone} to Famulor campaign ${campaign_id}? A running campaign may call this number.`
              );
              if (rejected) return rejected;

              this.super.introspect(
                `${this.caller}: Adding lead to Famulor campaign ${campaign_id}`
              );
              const res = fmt.one(
                await client.addLeadToCampaign({
                  campaign_id,
                  phone,
                  name,
                  email,
                  custom_fields,
                })
              );
              const id = Array.isArray(res) ? res[0]?.id : res?.id;
              return `Lead ${phone} added to Famulor campaign ${campaign_id}.${id ? ` Lead ID: ${id}.` : ""}`;
            });
          },
        });
      },
    };
  },
};

module.exports = {
  FamulorListAssistants,
  FamulorListPhoneNumbers,
  FamulorListCalls,
  FamulorGetCall,
  FamulorListCampaigns,
  FamulorMakeCall,
  FamulorAddLeadToCampaign,
};
