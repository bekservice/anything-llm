export { filterSkillCategories } from "../utils";

export const getFamulorSkills = (t) => ({
  read: {
    title: t("agent.skill.famulor.categories.read.title"),
    skills: [
      {
        name: "famulor-list-assistants",
        title: t("agent.skill.famulor.skills.listAssistants.title"),
        description: t("agent.skill.famulor.skills.listAssistants.description"),
      },
      {
        name: "famulor-list-phone-numbers",
        title: t("agent.skill.famulor.skills.listPhoneNumbers.title"),
        description: t(
          "agent.skill.famulor.skills.listPhoneNumbers.description"
        ),
      },
      {
        name: "famulor-list-calls",
        title: t("agent.skill.famulor.skills.listCalls.title"),
        description: t("agent.skill.famulor.skills.listCalls.description"),
      },
      {
        name: "famulor-get-call",
        title: t("agent.skill.famulor.skills.getCall.title"),
        description: t("agent.skill.famulor.skills.getCall.description"),
      },
      {
        name: "famulor-list-campaigns",
        title: t("agent.skill.famulor.skills.listCampaigns.title"),
        description: t("agent.skill.famulor.skills.listCampaigns.description"),
      },
    ],
  },
  write: {
    title: t("agent.skill.famulor.categories.write.title"),
    skills: [
      {
        name: "famulor-make-call",
        title: t("agent.skill.famulor.skills.makeCall.title"),
        description: t("agent.skill.famulor.skills.makeCall.description"),
      },
      {
        name: "famulor-add-lead-to-campaign",
        title: t("agent.skill.famulor.skills.addLeadToCampaign.title"),
        description: t(
          "agent.skill.famulor.skills.addLeadToCampaign.description"
        ),
      },
    ],
  },
});
