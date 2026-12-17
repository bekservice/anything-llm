const {
  isSingleUserMode,
} = require("../../utils/middleware/multiUserProtected");
const { validatedRequest } = require("../../utils/middleware/validatedRequest");
const {
  FamulorClient,
} = require("../../utils/agents/aibitat/plugins/famulor/lib");
const {
  DEFAULT_BASE_URL,
} = require("../../utils/agents/aibitat/plugins/famulor/lib");

function famulorAgentSkillEndpoints(app) {
  if (!app) return;

  app.get(
    "/admin/agent-skills/famulor/status",
    [validatedRequest, isSingleUserMode],
    async (_request, response) => {
      try {
        const config = await FamulorClient.getConfig();
        const hasApiKey = !!config.apiKey;

        return response.status(200).json({
          success: true,
          isConfigured: hasApiKey,
          config: {
            apiKey: hasApiKey ? "********" : "",
            baseUrl: config.baseUrl || DEFAULT_BASE_URL,
          },
        });
      } catch (e) {
        console.error("Famulor status error:", e);
        response.status(500).json({ success: false, error: e.message });
      }
    }
  );

  // Read-only connection check: lists one assistant with the stored key.
  app.get(
    "/admin/agent-skills/famulor/test",
    [validatedRequest, isSingleUserMode],
    async (_request, response) => {
      try {
        const client = await FamulorClient.fromSettings();
        await client.checkConnection();
        return response.status(200).json({ success: true });
      } catch (e) {
        return response
          .status(200)
          .json({ success: false, error: e.message, status: e.status ?? null });
      }
    }
  );
}

module.exports = { famulorAgentSkillEndpoints };
