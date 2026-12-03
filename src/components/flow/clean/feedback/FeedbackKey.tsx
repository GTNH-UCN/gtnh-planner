"use client";

import { tr } from "@/lib/i18n";
import { useLocaleRevision } from "@/lib/i18n/use-locale";
import { Bug } from "lucide-react";
import { openFeedback } from "./feedback-store";

/**
 * The top bar's red bug key (the mod's Feedback key). The chrome places it; it only opens the box
 * (FeedbackHost shows it).
 */
export function FeedbackKey({ className = "" }: { className?: string }) {
  const localeRevision = useLocaleRevision();

  return (
    <button
      type="button"
      aria-label={tr("Send feedback")} data-ui-label={"Send feedback"}
      title={tr("Send feedback: a bug, an idea, or a question")}
      className={`fb-topkey ${className}`}
      onClick={openFeedback}
    >
      <Bug size={14} strokeWidth={2.4} />
    </button>
  );
}
