import { API_BASE } from "@/utils/constants";
import { baseHeaders } from "@/utils/request";

const FamulorAgent = {
  /**
   * Get whether a Famulor API key is configured (the key itself is masked).
   * @returns {Promise<{success: boolean, isConfigured?: boolean, config?: {apiKey: string, baseUrl: string}, error?: string}>}
   */
  getStatus: async () => {
    return await fetch(`${API_BASE}/admin/agent-skills/famulor/status`, {
      method: "GET",
      headers: baseHeaders(),
    })
      .then((res) => res.json())
      .catch((e) => {
        console.error(e);
        return { success: false, error: e.message };
      });
  },

  /**
   * Read-only connection check against the Famulor API with the stored key.
   * @returns {Promise<{success: boolean, error?: string}>}
   */
  testConnection: async () => {
    return await fetch(`${API_BASE}/admin/agent-skills/famulor/test`, {
      method: "GET",
      headers: baseHeaders(),
    })
      .then((res) => res.json())
      .catch((e) => {
        console.error(e);
        return { success: false, error: e.message };
      });
  },
};

export default FamulorAgent;
