import React, { useEffect, useRef, useState } from "react";
import Toggle, { SimpleToggleSwitch } from "@/components/lib/Toggle";
import { useTranslation } from "react-i18next";
import {
  CircleNotch,
  CheckCircle,
  XCircle,
  PhoneCall,
} from "@phosphor-icons/react";
import Admin from "@/models/admin";
import FamulorAgent from "@/models/famulorAgent";
import { getFamulorSkills, filterSkillCategories } from "./utils";
import FamulorIcon from "./famulor.png";

const DEFAULT_BASE_URL = "https://app.famulor.io/api/v1";

export default function FamulorSkillPanel({
  title,
  skill,
  toggleSkill,
  enabled = false,
  disabled = false,
  setHasChanges,
  hasChanges = false,
}) {
  const { t } = useTranslation();
  const [disabledSkills, setDisabledSkills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState(DEFAULT_BASE_URL);
  const [searchTerm, setSearchTerm] = useState("");
  const [testState, setTestState] = useState(null); // null | "running" | "ok" | error string
  const prevHasChanges = useRef(hasChanges);
  const skillCategories = getFamulorSkills(t);

  const applyStatus = (statusRes) => {
    if (statusRes?.success && statusRes.config) {
      setApiKey(statusRes.config.apiKey || "");
      setBaseUrl(statusRes.config.baseUrl || DEFAULT_BASE_URL);
    }
  };

  useEffect(() => {
    setLoading(true);
    Promise.all([
      Admin.systemPreferencesByFields(["disabled_famulor_skills"]),
      FamulorAgent.getStatus(),
    ])
      .then(([prefsRes, statusRes]) => {
        setDisabledSkills(prefsRes?.settings?.disabled_famulor_skills ?? []);
        applyStatus(statusRes);
      })
      .catch(() => setDisabledSkills([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (prevHasChanges.current === true && hasChanges === false) {
      Promise.all([
        Admin.systemPreferencesByFields(["disabled_famulor_skills"]),
        FamulorAgent.getStatus(),
      ])
        .then(([prefsRes, statusRes]) => {
          setDisabledSkills(prefsRes?.settings?.disabled_famulor_skills ?? []);
          applyStatus(statusRes);
        })
        .catch(() => {});
    }
    prevHasChanges.current = hasChanges;
  }, [hasChanges]);

  function toggleSubSkill(skillName) {
    setHasChanges(true);
    setDisabledSkills((prev) =>
      prev.includes(skillName)
        ? prev.filter((s) => s !== skillName)
        : [...prev, skillName]
    );
  }

  async function runTest() {
    setTestState("running");
    const res = await FamulorAgent.testConnection();
    setTestState(res?.success ? "ok" : res?.error || "failed");
  }

  const filtered = filterSkillCategories(skillCategories, searchTerm);

  if (loading) {
    return (
      <div className="flex justify-center items-center h-full">
        <CircleNotch
          size={24}
          className="animate-spin text-theme-text-primary"
        />
      </div>
    );
  }

  return (
    <div className="p-2">
      <HiddenFormInputs
        disabledSkills={disabledSkills}
        apiKey={apiKey}
        baseUrl={baseUrl}
      />
      <div className="flex flex-col gap-y-[18px] max-w-[500px]">
        <div className="flex w-full justify-between items-center">
          <div className="flex items-center gap-x-2">
            <img src={FamulorIcon} alt="Famulor" width={24} height={24} />
            <label className="text-theme-text-primary text-md font-bold">
              {title}
            </label>
          </div>
          <Toggle
            size="lg"
            enabled={enabled}
            disabled={disabled}
            onChange={() => toggleSkill(skill)}
          />
        </div>
        <p className="text-theme-text-secondary text-opacity-60 text-xs font-medium">
          {t("agent.skill.famulor.description")}{" "}
          <a
            href="https://docs.famulor.io"
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            {t("agent.skill.famulor.docs")}
          </a>
        </p>

        <div className="flex flex-col gap-y-2">
          <label className="text-theme-text-primary text-sm font-semibold">
            {t("agent.skill.famulor.apiKey")}
          </label>
          <input
            type="password"
            autoComplete="off"
            value={apiKey}
            placeholder="fam_..."
            onChange={(e) => {
              setApiKey(e.target.value);
              setHasChanges(true);
              setTestState(null);
            }}
            className="border-none bg-theme-settings-input-bg text-theme-text-primary placeholder:text-theme-settings-input-placeholder text-sm rounded-lg focus:outline-primary-button active:outline-primary-button outline-none block w-full py-2 px-4"
          />
          <p className="text-theme-text-secondary text-opacity-60 text-xs">
            {t("agent.skill.famulor.apiKeyHelp")}
          </p>
        </div>

        <div className="flex flex-col gap-y-2">
          <label className="text-theme-text-primary text-sm font-semibold">
            {t("agent.skill.famulor.baseUrl")}
          </label>
          <input
            type="text"
            value={baseUrl}
            placeholder={DEFAULT_BASE_URL}
            onChange={(e) => {
              setBaseUrl(e.target.value);
              setHasChanges(true);
              setTestState(null);
            }}
            className="border-none bg-theme-settings-input-bg text-theme-text-primary placeholder:text-theme-settings-input-placeholder text-sm rounded-lg focus:outline-primary-button active:outline-primary-button outline-none block w-full py-2 px-4"
          />
          <p className="text-theme-text-secondary text-opacity-60 text-xs">
            {t("agent.skill.famulor.baseUrlHelp")}
          </p>
        </div>

        <div className="flex items-center gap-x-3">
          <button
            type="button"
            onClick={runTest}
            disabled={testState === "running" || !apiKey || hasChanges}
            className="border border-theme-text-primary text-theme-text-primary text-xs font-semibold rounded-lg px-3 py-1.5 disabled:opacity-50"
          >
            {testState === "running"
              ? t("agent.skill.famulor.testing")
              : t("agent.skill.famulor.testConnection")}
          </button>
          {testState === "ok" && (
            <span className="flex items-center gap-x-1 text-green-500 text-xs">
              <CheckCircle size={14} /> {t("agent.skill.famulor.testOk")}
            </span>
          )}
          {testState && !["ok", "running"].includes(testState) && (
            <span className="flex items-center gap-x-1 text-red-500 text-xs">
              <XCircle size={14} /> {testState}
            </span>
          )}
          {hasChanges && (
            <span className="text-theme-text-secondary text-opacity-60 text-xs">
              {t("agent.skill.famulor.saveBeforeTest")}
            </span>
          )}
        </div>

        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder={t("agent.skill.famulor.search")}
          className="border-none bg-theme-settings-input-bg text-theme-text-primary placeholder:text-theme-settings-input-placeholder text-sm rounded-lg outline-none block w-full py-2 px-4"
        />

        {Object.entries(filtered).map(([key, category]) => (
          <div key={key} className="flex flex-col gap-y-2">
            <div className="flex items-center gap-x-2">
              <PhoneCall size={16} className="text-theme-text-primary" />
              <p className="text-theme-text-primary text-sm font-semibold">
                {category.title}
              </p>
            </div>
            {category.skills.map((s) => (
              <div
                key={s.name}
                className="flex items-center justify-between gap-x-4 py-1"
              >
                <div>
                  <p className="text-theme-text-primary text-sm">{s.title}</p>
                  <p className="text-theme-text-secondary text-opacity-60 text-xs">
                    {s.description}
                  </p>
                </div>
                <SimpleToggleSwitch
                  enabled={!disabledSkills.includes(s.name)}
                  onChange={() => toggleSubSkill(s.name)}
                  size="md"
                />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function HiddenFormInputs({ disabledSkills, apiKey, baseUrl }) {
  const configJson = JSON.stringify({
    apiKey: apiKey || "",
    baseUrl: baseUrl || "",
  });
  return (
    <>
      <input
        name="system::disabled_famulor_skills"
        type="hidden"
        value={disabledSkills.join(",")}
      />
      <input
        name="system::famulor_agent_config"
        type="hidden"
        value={configJson}
      />
    </>
  );
}
