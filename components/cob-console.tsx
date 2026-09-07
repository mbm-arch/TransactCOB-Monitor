"use client";

import { useEffect, useState } from "react";
import { Database, PlayCircle, Workflow } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { CobAutomationPanel } from "@/components/cob-automation-panel";
import { CobExecutionPanel } from "@/components/cob-execution-panel";
import { PostCobPanel } from "@/components/post-cob-panel";
import { Button } from "@/components/ui/button";
import translations from "@/lib/i18n/ui-translations.json";
import { cn } from "@/lib/utils";

type CobConsoleProps = {
  initialAgentStatusEnquiry: string;
};

type MainTab = "execution" | "post-cob" | "automation";
type UiLanguage = "es" | "en";
type TranslationDictionary = typeof translations;
type TranslationKey = keyof TranslationDictionary["es"];

const TABS: Array<{
  id: MainTab;
  labelKey: TranslationKey;
  icon: LucideIcon;
}> = [
  { id: "execution", labelKey: "tabExecution", icon: PlayCircle },
  { id: "post-cob", labelKey: "tabPostCob", icon: Database },
  { id: "automation", labelKey: "tabAutomation", icon: Workflow }
];

export function CobConsole({ initialAgentStatusEnquiry }: CobConsoleProps) {
  const [activeTab, setActiveTab] = useState<MainTab>("execution");
  const [language, setLanguage] = useState<UiLanguage>("es");

  function t(key: TranslationKey): string {
    return translations[language][key] ?? translations.es[key];
  }

  useEffect(() => {
    const stored = localStorage.getItem("ui-language");
    if (stored === "es" || stored === "en") {
      setLanguage(stored);
    }
  }, []);

  useEffect(() => {
    localStorage.setItem("ui-language", language);
  }, [language]);

  return (
    <div className="min-h-screen bg-background">
      <div className="sticky top-0 z-20 border-b border-border/70 bg-background/95 px-4 py-3 backdrop-blur md:px-8">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-foreground">{t("shellTitle")}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="COB Monitor modules">
              {TABS.map((tab) => {
                const Icon = tab.icon;
                const selected = activeTab === tab.id;
                return (
                  <Button
                    key={tab.id}
                    type="button"
                    variant={selected ? "default" : "outline"}
                    size="sm"
                    role="tab"
                    aria-selected={selected}
                    className={cn("gap-2", selected ? "" : "bg-white/70")}
                    onClick={() => setActiveTab(tab.id)}
                  >
                    <Icon size={15} />
                    {t(tab.labelKey)}
                  </Button>
                );
              })}
            </div>
            <div className="flex items-center gap-2 rounded-full border border-border bg-white px-2 py-1" aria-label={t("languageLabel")}>
              <div className="flex flex-col gap-1" aria-hidden="true">
                <span className="h-2 w-2 rounded-full bg-danger/60" />
                <span className="h-2 w-2 rounded-full bg-warning/60" />
                <span className="h-2 w-2 rounded-full bg-success/60" />
              </div>
              <span className="text-xs font-medium">{t("languageLabel")}</span>
              <button
                type="button"
                className={cn(
                  "rounded-full px-2 py-1 text-[11px] font-semibold",
                  language === "es" ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
                )}
                onClick={() => setLanguage("es")}
              >
                {t("languageSpanish")}
              </button>
              <button
                type="button"
                className={cn(
                  "rounded-full px-2 py-1 text-[11px] font-semibold",
                  language === "en" ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
                )}
                onClick={() => setLanguage("en")}
              >
                {t("languageEnglish")}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div role="tabpanel">
        {activeTab === "execution" ? (
          <CobExecutionPanel initialAgentStatusEnquiry={initialAgentStatusEnquiry} language={language} />
        ) : null}
        {activeTab === "post-cob" ? <PostCobPanel language={language} /> : null}
        {activeTab === "automation" ? <CobAutomationPanel language={language} /> : null}
      </div>
    </div>
  );
}