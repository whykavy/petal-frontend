"use client";

import { Sparkles } from "lucide-react";
import type { WorkflowQuestion } from "@/lib/founder-workflow";

export function FounderQuestionPanel({
  question,
  isSubmitting,
  onSelect,
}: {
  question: WorkflowQuestion;
  isSubmitting: boolean;
  onSelect: (optionId: string, value: string) => void;
}) {
  return (
    <div className="mb-4 px-1">
      <div className="mb-2 flex items-center gap-2 text-[10px] font-medium uppercase tracking-[0.2em] text-[#6f948f]">
        <Sparkles className="size-3.5" />
        Next Step
      </div>
      <div className="text-[18px] font-medium tracking-[-0.02em] text-[#1b2430]">
        {question.prompt}
      </div>
      {question.helperText ? (
        <div className="mt-2 text-[12px] leading-5 text-[#97a4b0]">
          {question.helperText}
        </div>
      ) : null}
      {question.options.length > 0 ? (
        <div className="mt-4 space-y-1">
          {question.options.map((option) => (
            <button
              className="flex w-full items-start justify-between gap-4 px-2 py-2 text-left text-[13px] text-[#485665] transition-colors hover:bg-[#f5f9fb] disabled:cursor-not-allowed disabled:opacity-60"
              disabled={isSubmitting}
              key={option.id}
              onClick={() => onSelect(option.id, option.value)}
              type="button"
            >
              <span className="min-w-0">
                <span className="block text-[#1b2430]">{option.label}</span>
                {option.description ? (
                  <span className="mt-1 block text-[12px] leading-5 text-[#9aa7b4]">
                    {option.description}
                  </span>
                ) : null}
              </span>
              <span className="shrink-0 text-[#6f948f]">+</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
