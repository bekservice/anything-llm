const {
  FamulorListAssistants,
  FamulorListPhoneNumbers,
  FamulorListCalls,
  FamulorGetCall,
  FamulorListCampaigns,
  FamulorMakeCall,
  FamulorAddLeadToCampaign,
} = require("./tools.js");

const famulorAgent = {
  name: "famulor-agent",
  startupConfig: {
    params: {},
  },
  plugin: [
    // Read-only
    FamulorListAssistants,
    FamulorListPhoneNumbers,
    FamulorListCalls,
    FamulorGetCall,
    FamulorListCampaigns,

    // Write (asks the user for approval)
    FamulorMakeCall,
    FamulorAddLeadToCampaign,
  ],
};

module.exports = {
  famulorAgent,
};
